// offlineCopilot.test.mjs — the offline co-pilot's executable contract (v1.11).
//
// The offline co-pilot is the app's last brain when the network is gone, so the
// two ways it could lie are both pinned here:
//   1. claiming to be "ready" when nothing answered (fake availability), and
//   2. quietly swallowing a real provider error by retrying it locally.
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

const TMP = path.join(here, '.tmp-offline');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  execSync(
    'npx tsc ../../src/renderer/services/offlineCopilot.ts ../../src/renderer/types/electron.d.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node',
    { cwd: TMP, stdio: 'pipe', timeout: 90_000 }
  );
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const {
  probeOfflineCopilot, offlineCopilotProvider, offlineFallbackFor, isNetworkError, resetOfflineCopilotCache,
  LOCAL_COPILOT_BASE,
} = require(path.join(TMP, 'offlineCopilot.js'));

let probeCalls = [];
function installBridge(impl) {
  probeCalls = [];
  global.window = { electronAPI: { localProbe: impl ? (b) => { probeCalls.push(b); return impl(b); } : undefined } };
  resetOfflineCopilotCache();
}

const READY = { ok: true, baseUrl: LOCAL_COPILOT_BASE, models: ['revit-qwen3.5-9b', 'qwen2.5-7b-instruct'], model: 'revit-qwen3.5-9b', ms: 12 };

// ---- availability is never assumed -------------------------------------------
test('no bridge means "no co-pilot", never a fake ready', async () => {
  installBridge(null);
  const r = await probeOfflineCopilot({ force: true });
  assert.equal(r.ok, false);
  assert.equal(r.models.length, 0);
  assert.match(r.error, /bridge/);
});

test('a server that cannot be reached is reported as unreachable', async () => {
  installBridge(async () => ({ ok: false, baseUrl: LOCAL_COPILOT_BASE, models: [], model: null, ms: 3, error: 'سرور LM Studio اجرا نشده (ECONNREFUSED)', hint: 'lmstudio.ai' }));
  const r = await probeOfflineCopilot({ force: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /ECONNREFUSED/);
  assert.ok(r.hint, 'the user must be told what to do about it');
});

test('a throwing bridge surfaces the real message instead of crashing', async () => {
  installBridge(async () => { throw new Error('IPC receiver gone'); });
  const r = await probeOfflineCopilot({ force: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /IPC receiver gone/);
});

test('the probe is cached, and force re-asks the server', async () => {
  installBridge(async () => READY);
  await probeOfflineCopilot({ force: true });
  await probeOfflineCopilot();
  assert.equal(probeCalls.length, 1, 'a second read must not hit the server again');
  await probeOfflineCopilot({ force: true });
  assert.equal(probeCalls.length, 2, 'force must re-probe');
});

// ---- the provider handed to the loop ----------------------------------------
test('the local provider is keyed (so the cloud rescue can never reroute it)', () => {
  const p = offlineCopilotProvider('revit-qwen3.5-9b', 'http://127.0.0.1:1234/v1/');
  assert.equal(p.type, 'openai');
  assert.equal(p.baseUrl, 'http://127.0.0.1:1234/v1', 'baseUrl must be normalised (no trailing slash)');
  assert.equal(p.model, 'revit-qwen3.5-9b');
  assert.notEqual(p.apiKey, '', 'a keyless config is rerouted to the cloud by main/ai.ts rescue');
});

test('isNetworkError: transport only — a real provider answer is not a network error', () => {
  for (const ok of ['fetch failed', 'connect ECONNREFUSED 127.0.0.1:1234', 'getaddrinfo ENOTFOUND api.kilo.ai', 'EAI_AGAIN', 'socket hang up', 'ERR_INTERNET_DISCONNECTED', 'connect ETIMEDOUT']) {
    assert.equal(isNetworkError(ok), true, `expected transport: ${ok}`);
  }
  for (const no of ['HTTP 401 unauthorized', 'invalid API key', '404 model_not_found', 'model must be one of', '429 rate limit exceeded', '503 temporarily overloaded', 'quota exceeded', '']) {
    assert.equal(isNetworkError(no), false, `expected a real answer: ${no}`);
  }
});


// ---- the fallback decision ---------------------------------------------------
test('offlineFallbackFor: a transport failure with a live server yields the local provider', async () => {
  installBridge(async () => READY);
  const p = await offlineFallbackFor('fetch failed');
  assert.ok(p, 'a reachable local brain must be used');
  assert.equal(p.model, 'revit-qwen3.5-9b', 'the probe pick (fine-tuned Revit model) is used');
  assert.notEqual(p.apiKey, '');
});

test('offlineFallbackFor: the user preference wins, but only for a model the server listed', async () => {
  installBridge(async () => READY);
  const chosen = await offlineFallbackFor('fetch failed', { model: 'qwen2.5-7b-instruct' });
  assert.equal(chosen.model, 'qwen2.5-7b-instruct');
  const stale = await offlineFallbackFor('fetch failed', { model: 'model-that-no-longer-exists' });
  assert.equal(stale.model, 'revit-qwen3.5-9b', 'an unlisted preference falls back to the live pick, never a 404 guess');
});

test('offlineFallbackFor: never on a real provider answer, never when switched off, never when unreachable', async () => {
  installBridge(async () => READY);
  assert.equal(await offlineFallbackFor('404 model_not_found'), null, 'a model error must surface, not be rerouted');
  assert.equal(await offlineFallbackFor('HTTP 401 unauthorized'), null);
  assert.equal(await offlineFallbackFor('fetch failed', { enabled: false }), null, 'the off switch is honoured');
  installBridge(async () => ({ ok: false, baseUrl: LOCAL_COPILOT_BASE, models: [], model: null, ms: 1, error: 'ECONNREFUSED' }));
  assert.equal(await offlineFallbackFor('fetch failed'), null, 'no server means no fallback — the real error is shown');
});

// ---- live: the real local server on this machine -----------------------------
// Compiled the same way the app compiles it; if nothing is listening the test
// SKIPS with the probe's own error instead of pretending to have validated.
const localAI = (() => {
  try {
    execSync('npx tsc ../../src/main/localAI.ts --outDir . --module commonjs --target es2020 --skipLibCheck',
      { cwd: TMP, stdio: 'pipe', timeout: 60_000 });
    return require(path.join(TMP, 'localAI.js'));
  } catch { return null; }
})();

test('live probe: the multi-port probe uses whichever address really answers', { timeout: 30_000 }, async (t) => {
  if (!localAI) return t.skip('localAI.ts did not compile');
  installBridge(async (baseUrl) => localAI.localProbe(baseUrl));
  const r = await probeOfflineCopilot({ force: true });
  if (!r.ok) {
    assert.ok(r.error, 'a failed live probe must say why');
    assert.ok((r.attempts || []).length >= 1, 'every tried address must be reported');
    return t.skip(`no local server is answering: ${r.error}`);
  }
  assert.ok(r.models.length > 0, 'ok:true requires models the server actually listed');
  assert.equal(r.model, localAI.preferLocalModel(r.models), 'the pick must come from preferLocalModel over the real list');
  const revit = r.models.find((m) => /revit/i.test(m));
  if (revit) assert.equal(r.model, revit, 'the fine-tuned Revit model wins when present');
  assert.match(r.baseUrl, /^http:\/\/127\.0\.0\.1:\d+\/v1$/, 'baseUrl must be the address that answered');
  assert.ok(!(r.attempts || []).some((a) => a.baseUrl === r.baseUrl), 'a winner is never listed as a failed attempt');
  assert.equal(r.baseUrl, (await offlineFallbackFor('fetch failed'))?.baseUrl, 'the fallback must dial the SAME address that answered');
});

test('live probe: an address with nothing on it fails honestly (never ok:true)', { timeout: 30_000 }, async (t) => {
  if (!localAI) return t.skip('localAI.ts did not compile');
  installBridge(async (baseUrl) => localAI.localProbe(baseUrl));
  const r = await probeOfflineCopilot({ force: true, baseUrl: 'http://127.0.0.1:59999/v1' });
  assert.equal(r.ok, false, 'a dead port must never read as ready');
  assert.ok(r.error, 'the real reason must be reported');
});
test('main registers the probe and answers with what the server said', () => {
  const main = read('src/main/index.ts');
  assert.match(main, /ipcMain\.handle\('local:probe'/, 'the probe must be a real IPC handler');
  const local = read('src/main/localAI.ts');
  assert.match(local, /\/models/, 'the probe must ask the server, not guess');
  assert.match(local, /AbortSignal\.timeout\(PROBE_TIMEOUT_MS\)/, 'a hung server must not hang the app');
  assert.match(local, /preferLocalModel/, 'the model pick must be deterministic');
});

test('preload allow-lists the channel and exposes localProbe', () => {
  const preload = read('src/preload/index.ts');
  assert.match(preload, /'local:probe'/, 'the channel must be on the security allowlist');
  assert.match(preload, /localProbe: \(baseUrl\?: string\) => inv\('local:probe', baseUrl\)/, 'the bridge method must exist');
  assert.match(read('src/renderer/types/electron.d.ts'), /localProbe\?:/, 'the type must be declared');
});

test('the chat retries on the offline co-pilot instead of dying (both chat + task mode)', () => {
  const store = read('src/renderer/stores/chatStore.ts');
  assert.match(store, /offlineFallbackFor\(/, 'the store must ask for a fallback');
  assert.match(store, /offlineSwitchNote\(/, 'the switch must be announced in the process panel');
  // streamBridge is what BOTH modes stream through — the fallback must live there.
  const once = store.indexOf('const streamOnce');
  const bridge = store.indexOf('const streamBridge');
  assert.ok(once > 0 && bridge > once, 'streamOnce/streamBridge split must exist');
  assert.match(store, /return await streamOnce\(convId, local, messages, onDelta\)/, 'the retry must use the local provider');
});
