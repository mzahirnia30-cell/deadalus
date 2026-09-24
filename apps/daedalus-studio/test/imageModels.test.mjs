// imageModels.test.mjs — the image path's contract, entirely offline.
//
// main/ai.ts is compiled and loaded with `electron` stubbed (the same trick
// chat-kilo.test.mjs uses: it only touches ipcMain inside the handlers), and a
// local HTTP server plays the gateway. So every rule below is provable with no
// network and no key:
//
//   * the four response shapes the catalog's gateways actually return
//   * byte accounting — a "success" without decodable pixels is impossible
//   * the honesty rule: a refusal surfaces the PROVIDER'S words (a signed-out
//     Kilo answers image models with PAID_MODEL_AUTH_REQUIRED — verified live
//     2026-09-21), and a text-only answer is never reported as an image
//
// Run: node --test test/imageModels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import Module from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', '.tmp-image-models');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync(
  'npx tsc src/main/ai.ts --outDir ' + JSON.stringify(OUT) +
    ' --skipLibCheck --target es2022 --module commonjs --esModuleInterop --moduleResolution node',
  { cwd: ROOT, stdio: 'pipe' }
);

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { ipcMain: { handle() {} }, app: { getPath: () => ROOT } };
  return origLoad.call(this, request, ...rest);
};
const require = createRequire(import.meta.url);
const ai = require(path.join(OUT, 'ai.js'));

// A real 1×1 PNG — the bytes are valid, so nothing here is a shape-only guess.
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const pngDataUrl = 'data:image/png;base64,' + PNG_B64;
const pngBytes = Buffer.from(PNG_B64, 'base64').length;

// ---- A gateway we control, one case at a time -------------------------------
let current = { chat: { status: 200, body: {} }, generations: { status: 404, body: {} } };
const requests = [];
const server = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    let body = null;
    try { body = JSON.parse(raw); } catch { /* GET /models etc. */ }
    requests.push({ url: req.url, body });
    const reply = req.url.endsWith('/images/generations') ? current.generations : current.chat;
    res.writeHead(reply.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = 'http://127.0.0.1:' + server.address().port;
test.after(() => server.close());

const config = { type: 'openai', baseUrl, apiKey: '', model: 'google/gemini-3-pro-image-preview' };
const call = (extra) => ai.generateImage(config, { prompt: 'a concrete tower at dusk', ...extra });

// ---- Response shapes → one success contract ---------------------------------
// Each case is a gateway reply; `ok` is the only thing the UI branches on, so it
// must be impossible to claim an image that did not arrive.
const SHAPES = [
  ['message.images[] (Kilo / OpenRouter)', {
    chat: { status: 200, body: { choices: [{ message: { images: [{ image_url: { url: pngDataUrl } }] } }] } },
    expect: { ok: true },
  }],
  ['message.content[] parts (Gemini-style)', {
    chat: { status: 200, body: { choices: [{ message: { content: [{ type: 'text', text: 'here' }, { type: 'image_url', image_url: { url: pngDataUrl } }] } }] } },
    expect: { ok: true },
  }],
  ['markdown data URL inside content', {
    chat: { status: 200, body: { choices: [{ message: { content: 'Sure — ![render](' + pngDataUrl + ')' } }] } },
    expect: { ok: true },
  }],
  ['/images/generations b64_json (DALL·E-style)', {
    chat: { status: 404, body: { error: { message: 'Not Found' } } },
    generations: { status: 200, body: { data: [{ b64_json: PNG_B64 }] } },
    expect: { ok: true },
  }],
  ['text-only answer', {
    chat: { status: 200, body: { choices: [{ message: { content: 'I cannot generate images.' } }] } },
    generations: { status: 200, body: { data: [] } },
    expect: { ok: false, errorMatch: /no image/i },
  }],
  ['signed-out gateway', {
    chat: { status: 401, body: { error: { message: 'You need to sign in to use this model.', code: 'PAID_MODEL_AUTH_REQUIRED' } } },
    expect: { ok: false, needsAuth: true, errorMatch: /PAID_MODEL_AUTH_REQUIRED|sign in/i },
  }],
  ['empty 200', {
    chat: { status: 200, body: { choices: [] } },
    generations: { status: 200, body: {} },
    expect: { ok: false },
  }],
];

for (const [name, c] of SHAPES) {
  test('image: ' + name, async () => {
    current = { chat: c.chat, generations: c.generations || { status: 404, body: {} } };
    const res = await call();
    assert.equal(res.ok, c.expect.ok, name + ' → ok');
    if (c.expect.ok) {
      assert.equal(res.dataUrl, pngDataUrl, 'the pixels come back untouched');
      assert.equal(res.bytes, pngBytes, 'bytes are the decoded length, not the base64 length');
      assert.equal(res.model, config.model);
    } else {
      assert.equal(res.dataUrl, undefined, 'a failed call never carries pixels');
      if (c.expect.needsAuth) assert.equal(res.needsAuth, true, 'credential refusals are flagged so the UI can point at Settings');
      if (c.expect.errorMatch) assert.match(res.error, c.expect.errorMatch);
      assert.ok(res.error && res.error.length, 'a failure always states why');
    }
  });
}

test('image: reference images and the image modality are actually sent', async () => {
  current = { chat: { status: 200, body: { choices: [{ message: { images: [{ url: pngDataUrl }] } }] } }, generations: { status: 404, body: {} } };
  requests.length = 0;
  const res = await call({ refs: [pngDataUrl, 'data:image/jpeg;base64,/9j/4AAQ'], aspect: '16:9' });
  assert.equal(res.ok, true);
  const body = requests[0].body;
  assert.equal(body.modalities.join(','), 'text,image', 'the image modality is requested');
  const parts = body.messages[0].content;
  assert.equal(parts[0].type, 'text');
  assert.match(parts[0].text, /16:9/, 'the aspect hint rides in the prompt');
  assert.equal(parts.filter((p) => p.type === 'image_url').length, 2, 'both references are sent as image parts');
});

test('image: a missing prompt or provider fails before any request', async () => {
  requests.length = 0;
  const noPrompt = await ai.generateImage(config, { prompt: '   ' });
  assert.equal(noPrompt.ok, false);
  assert.match(noPrompt.error, /prompt/i);
  const noProvider = await ai.generateImage({ type: 'openai', baseUrl: '', apiKey: '', model: '' }, { prompt: 'x' });
  assert.equal(noProvider.ok, false);
  assert.match(noProvider.error, /Settings/i, 'the message names where to fix it');
  assert.equal(requests.length, 0, 'nothing was sent for either');
});

// ---- Pure helpers -----------------------------------------------------------
test('image: id recognition covers the shipped catalog and rejects chat models', () => {
  const table = [
    ['google/gemini-3-pro-image-preview', true],
    ['google/gemini-3.1-flash-image', true],
    ['google/gemini-2.5-flash-image', true],
    ['openai/gpt-5-image', true],
    ['openai/gpt-5.4-image-2', true],
    ['anthropic/claude-opus-5', false],
    ['z-ai/glm-5.3-flash', false],
    ['', false],
  ];
  for (const [id, expected] of table) assert.equal(ai.isImageModel(id), expected, id || '(empty)');
  assert.match(ai.IMAGE_MODEL_DEFAULT, /gemini-3-pro-image/, 'the default is Nano Banana Pro');
});

test('image: byte accounting counts what it claims', () => {
  assert.equal(ai.dataUrlBytes(pngDataUrl), pngBytes);
  assert.equal(ai.dataUrlBytes('data:image/png;base64,'), 0);
  assert.equal(ai.dataUrlBytes('not-an-image'), 0);
});

test('image: extractImages reads every documented envelope, and nothing else', () => {
  const table = [
    [{ choices: [{ message: { images: [{ image_url: { url: pngDataUrl } }] } }] }, 1],
    [{ choices: [{ message: { content: [{ image_url: { url: pngDataUrl } }] } }] }, 1],
    [{ data: [{ b64_json: PNG_B64 }] }, 1],
    [{ data: [{ url: 'https://example.test/render.png' }] }, 1],
    [{ choices: [{ message: { content: 'no image here' } }] }, 0],
    [{}, 0],
    [null, 0],
  ];
  for (const [payload, count] of table) {
    assert.equal(ai.extractImages(payload).length, count, JSON.stringify(payload)?.slice(0, 60));
  }
});
