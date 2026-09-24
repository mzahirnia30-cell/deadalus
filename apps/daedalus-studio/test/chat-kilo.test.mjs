// chat-kilo.test.mjs — the chat path's contract with its gateway.
//
// Two halves, one file:
//   1. OFFLINE: a local stub gateway drives the shipped request code (main/ai.ts
//      is imported with `electron` stubbed, since it only uses ipcMain inside the
//      handlers) so the retry / fall-through / error-surfacing rules are provable
//      without a network. Every failure they encode was seen against Kilo live:
//      a rotated id answered 404 model_not_found, an overloaded upstream answered
//      HTTP 200 with an error INSIDE the stream, and a free upstream answered 200
//      with no text at all — which used to reach the user as an empty bubble.
//   2. LIVE, self-skipping: the real gateway, the ids we ship, and one real
//      completion + one real stream.
//
// Run: node --test test/chat-kilo.test.mjs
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
const OUT = path.join(ROOT, 'test', '.tmp-chat-kilo');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync(
  'npx tsc src/main/ai.ts src/renderer/services/aiService.ts src/renderer/services/providerPresets.ts ' +
    `--outDir ${JSON.stringify(OUT)} --skipLibCheck --target es2022 --module commonjs --esModuleInterop --moduleResolution node`,
  { cwd: ROOT, stdio: 'pipe' }
);

// main/ai.ts imports `electron`, which cannot load under plain node. It is only
// used inside the IPC handlers, which this test never registers.
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return { ipcMain: { handle() {} }, app: { getPath: () => ROOT } };
  return origLoad.call(this, request, ...rest);
};
const req = createRequire(import.meta.url);
const ai = req(path.join(OUT, 'main', 'ai.js'));
const svc = req(path.join(OUT, 'renderer', 'services', 'aiService.js'));
const { PROVIDER_PRESETS } = req(path.join(OUT, 'renderer', 'services', 'providerPresets.js'));

const KILO = PROVIDER_PRESETS.find((p) => p.key === 'kilo');
const FREE_MODEL = svc.BUILTIN_FREE_PROVIDER.model;
// Verified live (2026-09-20): answers "pong" with real content. The previous id
// (deepseek/deepseek-v4-flash-0731:free) no longer exists in the catalog, which
// the shipped-ids test below caught — ids drift, so this one is measured too.
const RELIABLE_FREE_MODEL = 'nex-agi/nex-n2.5-mini:free';
const USER_MSG = [{ role: 'user', content: 'Reply with exactly one word: pong' }];
const config = (baseUrl, model) => ({ type: 'openai', baseUrl, apiKey: '', model });

// ---------------------------------------------------------------------------
// 1. Offline: the shipped logic, against a scripted gateway
// ---------------------------------------------------------------------------

/** A stub gateway: per-model replies, plus a /models catalog. Records calls. */
async function stubGateway(script) {
  const calls = [];
  const server = createServer((rawReq, res) => {
    let body = '';
    rawReq.on('data', (c) => (body += c));
    rawReq.on('end', () => {
      const send = (status, payload) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (rawReq.url.startsWith('/models')) {
        if (script.catalogError) return send(script.catalogError, {});
        return send(200, { data: (script.catalog || []).map((id) => ({ id })) });
      }
      const { model } = JSON.parse(body || '{}');
      calls.push(model);
      const reply = script.models[model];
      if (!reply) return send(404, { error: "The requested model '" + model + "' does not exist.", error_type: 'model_not_found' });
      if (reply.status) return send(reply.status, reply.body);
      if (reply.stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        for (const frame of reply.stream) res.write('data: ' + JSON.stringify(frame) + '\n\n');
        return res.end();
      }
      return send(200, reply.json);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    baseUrl: 'http://127.0.0.1:' + server.address().port,
    calls,
    close: () => new Promise((r) => server.close(r)),
  };
}

const text = (content) => ({ json: { model: 'stub', choices: [{ message: { content } }], usage: { total_tokens: 3 } } });
const silence = { json: { model: 'stub', choices: [{ message: { content: '' } }], usage: { total_tokens: 3 } } };

test('a silent model falls through to the next candidate instead of an empty bubble', async () => {
  const gw = await stubGateway({ models: { 'silent:free': silence, 'good:free': text('pong') } });
  try {
    const result = await ai.callOpenAICompatible(config(gw.baseUrl, 'silent:free'), USER_MSG, { fallbackModels: ['good:free'] });
    assert.equal(result.content, 'pong');
    // Silent once, retried once (each request may reach a different upstream), then advanced.
    assert.deepEqual(gw.calls, ['silent:free', 'silent:free', 'good:free']);
  } finally {
    await gw.close();
  }
});

test('a chain that produces nothing fails loudly, naming what was tried', async () => {
  const gw = await stubGateway({ models: { 'a:free': silence, 'b:free': silence } });
  try {
    await assert.rejects(
      ai.callOpenAICompatible(config(gw.baseUrl, 'a:free'), USER_MSG, { fallbackModels: ['b:free'] }),
      /no text \(tried: a:free, b:free\)/
    );
  } finally {
    await gw.close();
  }
});

test('a stream that errors before any token moves on; the next model answers', async () => {
  const gw = await stubGateway({
    models: {
      'busy:free': { stream: [{ choices: [], error: { code: 503, message: 'Upstream error from Nvidia: Service temporarily overloaded' } }] },
      'good:free': { stream: [{ model: 'stub', choices: [{ delta: { content: 'po' } }] }, { choices: [{ delta: { content: 'ng' } }] }, { choices: [], usage: { total_tokens: 9 } }] },
    },
  });
  try {
    const deltas = [];
    const result = await ai.streamOpenAICompatible(config(gw.baseUrl, 'busy:free'), USER_MSG, { fallbackModels: ['good:free'] }, (t) => deltas.push(t));
    assert.deepEqual(deltas, ['po', 'ng'], 'the chat page renders exactly these deltas');
    assert.equal(result.content, 'pong');
    assert.equal(result.tokensUsed, 9);
    assert.deepEqual(gw.calls, ['busy:free', 'busy:free', 'good:free']);
  } finally {
    await gw.close();
  }
});

test('a stream that fails for a real reason (auth) is reported, not retried into silence', async () => {
  const gw = await stubGateway({
    models: { 'paid:free': { status: 401, body: { error: { message: 'You need to sign in to use this model.' }, error_type: 'paid_model_auth_required' } } },
  });
  try {
    await assert.rejects(
      ai.streamOpenAICompatible(config(gw.baseUrl, 'paid:free'), USER_MSG, { fallbackModels: ['good:free'] }, () => {}),
      /Provider error 401.*sign in/
    );
    assert.deepEqual(gw.calls, ['paid:free'], 'a 401 is not worth retrying or falling through');
  } finally {
    await gw.close();
  }
});

test('a rotated model id heals itself against the gateway catalog', async () => {
  const gw = await stubGateway({ catalog: ['x-ai/live-fast:free'], models: { 'x-ai/live-fast:free': text('pong') } });
  try {
    const result = await ai.callOpenAICompatible(config(gw.baseUrl, 'x-ai/dead-id:free'), USER_MSG, { fallbackModels: [] });
    assert.equal(result.healedFrom, 'x-ai/dead-id:free');
    assert.equal(result.content, 'pong');
  } finally {
    await gw.close();
  }
});

test('readStreamChunk: payload → one explicit shape (fixtures captured live)', () => {
  const table = [
    ['[DONE]', { done: true }],
    ['{"model":"deepseek/x","choices":[{"delta":{"content":"pong"}}],"usage":{"total_tokens":7}}', { model: 'deepseek/x', delta: 'pong', tokens: 7 }],
    // Kilo free tier, overloaded upstream: HTTP 200, no choices, an error inside.
    ['{"choices":[],"error":{"code":503,"message":"Upstream error from Nvidia: Service temporarily overloaded"}}', { transient: 'Upstream error from Nvidia: Service temporarily overloaded' }],
    ['{"error":{"message":"You need to sign in to use this model."}}', { error: 'You need to sign in to use this model.' }],
    ['', {}],
    ['not json at all', {}],
    ['{"choices":[{"delta":{}}]}', {}],
    // Reasoning models on the free router: the answer arrives in `reasoning` with
    // `content: null` (captured live). Reading only `content` emptied the bubble.
    ['{"choices":[{"delta":{"content":null,"reasoning":"pong"}}]}', { delta: 'pong' }],
    ['{"choices":[{"delta":{"reasoning_content":"pong"}}]}', { delta: 'pong' }],
    ['{"choices":[{"delta":{"content":"real answer","reasoning":"thinking"}}]}', { delta: 'real answer' }],
  ];
  for (const [payload, expected] of table) {
    assert.deepEqual(ai.readStreamChunk(payload), expected, 'payload: ' + payload);
  }
});

test('pickHealedModel: exact ids win, a keyless id never heals into a paid one', () => {
  const catalog = ['anthropic/claude-opus-5', 'anthropic/claude-opus-5:online', 'x-ai/grok-4.6', 'x-ai/grok-4-fast:free', 'qwen/qwen3.8-27b:free'];
  const table = [
    // current, allowed, expected
    ['anthropic/claude-opus-5', catalog, 'anthropic/claude-opus-5'],
    ['anthropic/claude-opus-5:online', catalog, 'anthropic/claude-opus-5:online'],
    ['anthropic/claude-opus-4.5', catalog, 'anthropic/claude-opus-5'],
    ['x-ai/grok-4-fast', catalog, 'x-ai/grok-4.6'],
    ['x-ai/grok-4-fast:free', catalog, 'x-ai/grok-4-fast:free'],
    ['missing/vendor:free', catalog, 'x-ai/grok-4-fast:free'],
    ['kilo-auto/free', ['paid/only'], null], // nothing keyless to heal to
    ['', catalog, null],
    ['m1', [], null],
  ];
  for (const [current, allowed, expected] of table) {
    assert.equal(ai.pickHealedModel(current, allowed), expected, 'current: ' + current);
  }
});

test('getActiveProviderConfig: configured providers win; resolveProvider never returns null', () => {
  const provider = (over) => ({ id: 'p1', name: 'Mine', type: 'openai', apiKey: 'k', baseUrl: 'https://x/v1', enabled: true, models: [{ id: 'm1', name: 'm1', enabled: true }], ...over });
  const table = [
    [{}, null],
    [{ aiProviders: [] }, null],
    [{ aiProviders: [provider({})] }, 'm1'],
    [{ aiProviders: [provider({ enabled: false })] }, null],
    [{ aiProviders: [provider({ models: [] })] }, null],
    [{ aiProviders: [provider({ models: [{ id: 'm1', name: 'm1', enabled: false }] })] }, null],
    [{ aiProviders: [provider({}), provider({ id: 'p2', name: 'Other', models: [{ id: 'm2', name: 'm2', enabled: true }] })], defaultModel: 'm2' }, 'm2'],
  ];
  for (const [settings, expected] of table) {
    const got = svc.getActiveProviderConfig(settings);
    assert.equal(got && got.model, expected, 'configured providers: ' + (settings.aiProviders || []).length);
  }
  assert.equal(svc.resolveProvider({}).model, FREE_MODEL);
  assert.equal(svc.isBuiltinProvider(svc.resolveProvider({})), true);
  assert.equal(svc.isBuiltinProvider(svc.getActiveProviderConfig({ aiProviders: [provider({})] })), false);
  assert.equal(svc.BUILTIN_FREE_PROVIDER.apiKey, '', 'the built-in must not carry a key');
});

// ---------------------------------------------------------------------------
// 2. Live gateway (skips cleanly when it is unreachable)
// ---------------------------------------------------------------------------

const live = await (async () => {
  try {
    const res = await fetch(KILO.baseUrl + '/models', { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return { ok: false, why: 'models HTTP ' + res.status };
    const ids = ((await res.json()).data || []).map((m) => m.id);
    return ids.length ? { ok: true, ids } : { ok: false, why: 'empty catalog' };
  } catch (err) {
    return { ok: false, why: String(err && err.message) };
  }
})();
const skip = live.ok ? false : 'Kilo gateway unreachable: ' + live.why;

test('every id we ship exists in the live catalog', { skip }, () => {
  const shipped = [...KILO.quickModels, KILO.defaultModel, ...svc.BUILTIN_FREE_MODELS];
  const missing = shipped.filter((id) => !live.ids.includes(id));
  assert.deepEqual([...new Set(missing)], [], 'stale ids would answer 404 model_not_found');
  assert.equal(KILO.defaultModel, svc.BUILTIN_FREE_PROVIDER.model, 'the preset default is the keyless one');
  for (const id of svc.BUILTIN_FREE_MODELS) assert.ok(ai.isKeylessModel(id), 'not credential-free: ' + id);
});

test('a real completion through the shipped call path returns text', { skip }, async () => {
  const result = await ai.callOpenAICompatible(config(KILO.baseUrl, RELIABLE_FREE_MODEL), USER_MSG, { maxTokens: 64 });
  assert.ok(result.content.trim().length > 0, 'empty reply: ' + JSON.stringify(result));
  assert.ok(result.tokensUsed > 0, 'usage should be reported');
  assert.ok(result.model, 'the answering model should be named');
});

test('the streaming path emits deltas the chat page can render', { skip }, async () => {
  const deltas = [];
  const result = await ai.streamOpenAICompatible(config(KILO.baseUrl, RELIABLE_FREE_MODEL), USER_MSG, { maxTokens: 64 }, (t) => deltas.push(t));
  assert.ok(deltas.length > 0, 'no delta reached the renderer');
  assert.equal(deltas.join(''), result.content, 'streamed text must equal the final text');
});

test('a model id that no longer exists heals against the live catalog', { skip }, async () => {
  const stale = 'x-ai/grok-4-fast:free'; // shipped once, gone from the catalog since
  assert.ok(!live.ids.includes(stale), 'fixture is no longer stale — pick another dead id');
  // The reliable free model is a fallback so the assertion does not depend on the
  // healed upstream being healthy — a saturated free tier is a normal condition.
  const result = await ai.callOpenAICompatible(config(KILO.baseUrl, stale), USER_MSG, { maxTokens: 64, fallbackModels: [RELIABLE_FREE_MODEL] });
  assert.equal(result.healedFrom, stale);
  assert.ok(result.content.trim().length > 0);
  if (result.model !== RELIABLE_FREE_MODEL) {
    assert.ok(ai.isKeylessModel(result.model), 'a keyless request must heal to a keyless model, got ' + result.model);
  }
});
