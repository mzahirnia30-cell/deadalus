// voiceRelay.test.mjs — the interaction space contract (v1.12).
//
// The local model FORMULATES the voice turn; the main API receives an envelope
// whose sender line names the local peer. The ways this could lie are pinned:
//   1. sending a fake "relayed" message when nothing local answered,
//   2. inventing a model id instead of using the probe's own answer,
//   3. silently dropping speech instead of announcing the downgrade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import * as fs from 'node:fs';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const TMP = path.join(here, '.tmp-voicerelay');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  execSync(
    'npx tsc ../../src/renderer/services/voiceRelay.ts ../../src/renderer/services/offlineCopilot.ts ../../src/renderer/types/electron.d.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node',
    { cwd: TMP, stdio: 'pipe', timeout: 90_000 }
  );
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const { relayVoiceTurn, envelope, LOCAL_FORMULATOR } = require(path.join(TMP, 'voiceRelay.js'));

const ON = { voiceRelay: { enabled: true } };
const OFF = { voiceRelay: { enabled: false } };
const probeOk = (model = 'revit-qwen3.5-9b') => async () => ({
  ok: true, baseUrl: 'http://127.0.0.1:1235/v1', models: [model], model, ms: 9,
});

test('disabled relay passes the raw transcript through, silently by design', async () => {
  const r = await relayVoiceTurn('  سلام  ', OFF);
  assert.equal(r.sent, 'سلام');
  assert.equal(r.relayed, false);
  assert.equal(r.error, undefined);
});

test('relayed message carries the probe model id in the sender line', async () => {
  const r = await relayVoiceTurn('دیوار بکش', ON, {
    probe: probeOk('my-local-model'),
    chat: async () => ({ ok: true, text: 'لطفاً یک دیوار بکش' }),
  });
  assert.equal(r.relayed, true);
  assert.equal(r.localModel, 'my-local-model');
  assert.ok(r.sent.startsWith('[DAEDALUS-Local · my-local-model]\n'));
  assert.ok(r.sent.includes('دیوار'));
});

test('probe failure falls back to raw transcript with the real reason', async () => {
  const r = await relayVoiceTurn('تست', ON, {
    probe: async () => ({ ok: false, baseUrl: 'x', models: [], model: null, ms: 3, error: 'ECONNREFUSED' }),
    chat: async () => { throw new Error('must not be called'); },
  });
  assert.equal(r.sent, 'تست');
  assert.equal(r.relayed, false);
  assert.match(r.error, /ECONNREFUSED/);
});

test('empty local answer falls back, never sends a fake envelope', async () => {
  const r = await relayVoiceTurn('تست', ON, {
    probe: probeOk(),
    chat: async () => ({ ok: false, error: 'local model returned an empty message' }),
  });
  assert.equal(r.sent, 'تست');
  assert.equal(r.relayed, false);
  assert.match(r.error, /empty/);
});

test('envelope is presentation to the API, visible to the user too', () => {
  assert.equal(envelope('m', 'hi'), '[DAEDALUS-Local · m]\nhi');
  assert.ok(LOCAL_FORMULATOR.includes('Output ONLY'));
});

test('Chat routes spoken transcripts through the relay with an announced fallback', () => {
  const src = read('src/renderer/routes/Chat.tsx');
  assert.match(src, /relayVoiceTurn/);
  assert.match(src, /relay\.relayed/);
  assert.match(src, /relay\.error/);
});

test('main registers local:chat and preload allow-lists it', () => {
  assert.match(read('src/main/index.ts'), /ipcMain\.handle\('local:chat'/);
  assert.match(read('src/preload/index.ts'), /'local:chat'/);
  assert.match(read('src/preload/index.ts'), /localChat/);
});
