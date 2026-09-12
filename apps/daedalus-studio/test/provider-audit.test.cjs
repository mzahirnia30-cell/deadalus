// Deterministic negative-case matrix for the provider-audit agent branch
// (src/renderer/stores/agentTeamStore.ts, agent.kind === 'provider-audit').
//
// This does NOT touch Electron, MCP, or the network. It compiles the pure
// providerModels.ts on the fly (same pattern as providerModels.test.mjs) and
// executes a thin replica of the store audit step dispatch against fake IPC
// handlers that return the exact shapes ai:list-models / ai:test-connection
// produce.
//
// Run: npm run test:provider-audit
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const { rmSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

// In CommonJS, __dirname, __filename, and require are built-in globals.
// __dirname here is .../test/, so ROOT is the project root (one level up).
const ROOT = path.resolve(__dirname, '..'); // apps/daedalus-studio
const SRC = path.join(ROOT, 'src', 'main', 'providerModels.ts');
const OUT = path.join(ROOT, 'test', '.tmp-provider-audit');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync('npx tsc ' + JSON.stringify(SRC) + ' --outDir ' + JSON.stringify(OUT) + ' --skipLibCheck --target es2020 --module commonjs', {
  cwd: ROOT,
  stdio: 'pipe',
});
const pmRequire = createRequire(__filename);
const pm = pmRequire(path.join(OUT, 'providerModels.js'));

// --- Shape helpers (mirror the real IPC result shapes) --------------------

function listResult(models, latency, error) {
  return { models: models || [], latency: latency == null ? 5 : latency, error: error || null };
}

function model(id, displayName) {
  return displayName ? { id: id, displayName: displayName } : { id: id };
}

function connResult(connected, latency, error) {
  return { connected: connected, latency: latency == null ? 5 : latency, error: error || null };
}

// --- Provider-audit step replica ------------------------------------------

// Mirrors the store's provider-audit branch effects (findings accumulation),
// not the full run lifecycle.
function runProviderAudit(providers, listModels, testConnection) {
  const findings = [];
  const enabled = providers.filter((p) => p && p.enabled !== false);

  // step 0/1 informational - not asserted here, but exercised.
  const withKeys = enabled.filter((p) => typeof p.apiKey === 'string' && p.apiKey);
  const unknownPrefix = withKeys.filter((p) => !pm.detectProviderFromKey(p.apiKey));

  // step 2: model discovery -> findings on error
  const discoveryResults = enabled.map((p) => {
    const r = listModels({ type: p.type, baseUrl: (p.baseUrl || ''), apiKey: (p.apiKey || ''), model: '' });
    return { name: String(p.name || p.type), error: r.error, count: r.models.length };
  });
  for (const r of discoveryResults) {
    if (r.error) {
      findings.push({ severity: 'warning', title: r.name + ': model discovery failed', selector: 'ai:list-models', detail: r.error, fix: 'Check the API key and base URL, then re-run Fetch Models in Settings.' });
    }
  }

  // step 3: connectivity -> findings on failure
  const connResults = enabled.map((p) => {
    const r = testConnection({ type: p.type, baseUrl: (p.baseUrl || ''), apiKey: (p.apiKey || ''), model: '' });
    return { name: String(p.name || p.type), connected: r.connected, latency: r.latency, error: r.error };
  });
  for (const r of connResults) {
    if (!r.connected) {
      findings.push({ severity: 'warning', title: r.name + ': connection failed', selector: 'ai:test-connection', detail: r.error || 'no response', fix: 'Test Connection in Settings shows the same error with context.' });
    }
  }

  return { findings, discoveryResults, connResults, withKeys: withKeys.length, unknownPrefix: unknownPrefix.length };
}

// --- Provider factories ---------------------------------------------------

function cursorProvider(apiKey) {
  return { id: 'p1', name: 'Cursor', type: 'cursor', apiKey: apiKey, baseUrl: 'https://api.cursor.com/v1', enabled: true, models: [] };
}

function anthropicProvider(apiKey) {
  return { id: 'p2', name: 'Anthropic', type: 'anthropic', apiKey: apiKey, baseUrl: 'https://api.anthropic.com/v1', enabled: true, models: [] };
}

// --- Tests ----------------------------------------------------------------

test('empty settings -> no findings, no fake PASS', () => {
  const row = runProviderAudit([], () => listResult([], 5, null), () => connResult(true, 5, null));
  assert.equal(row.findings.length, 0);
  assert.equal(row.withKeys, 0);
  assert.equal(row.unknownPrefix, 0);
});

test('bad-key Cursor provider -> auth findings on both discovery and connectivity', () => {
  const row = runProviderAudit(
    [cursorProvider('not-a-real-key')],
    () => listResult([], 5, 'Authentication failed (HTTP 401) - check your API key'),
    () => connResult(false, 5, 'Authentication failed (HTTP 401) - check your API key')
  );
  assert.equal(row.findings.length, 2);
  assert.ok(row.findings.some((f) => f.selector === 'ai:list-models'));
  assert.ok(row.findings.some((f) => f.selector === 'ai:test-connection'));
  assert.ok(row.findings.every((f) => f.severity === 'warning'));
});

test('reachable-but-empty catalog -> discovery failure recorded verbatim', () => {
  const row = runProviderAudit(
    [cursorProvider('crsr_goodkey')],
    () => listResult([], 5, 'The provider returned no models.'),
    () => connResult(true, 5, null)
  );
  assert.equal(row.findings.length, 1);
  assert.equal(row.findings[0].selector, 'ai:list-models');
  assert.equal(row.findings[0].detail, 'The provider returned no models.');
  assert.equal(row.discoveryResults[0].count, 0);
});

test('reachable catalog with models (incl AUTO-style) -> clean matrix, no findings', () => {
  const row = runProviderAudit(
    [cursorProvider('crsr_goodkey')],
    () => listResult([model('composer-2', 'Composer 2'), model('auto', 'AUTO (Cursor default)')], 12, null),
    () => connResult(true, 45, null)
  );
  assert.equal(row.findings.length, 0);
  assert.equal(row.discoveryResults[0].count, 2);
  assert.equal(row.connResults[0].connected, true);
});

test('reachable Anthropic provider with Opus 5 -> clean matrix, no findings', () => {
  const row = runProviderAudit(
    [anthropicProvider('sk-ant-real-key')],
    () => listResult([model('claude-opus-5', 'Claude Opus 5'), model('claude-opus-5:online', 'Claude Opus 5 (online)')], 10, null),
    () => connResult(true, 30, null)
  );
  assert.equal(row.findings.length, 0);
  assert.equal(row.discoveryResults[0].count, 2);
  assert.equal(row.connResults[0].connected, true);
});

test('provider with unknown key prefix -> reported in credential step', () => {
  const row = runProviderAudit(
    [cursorProvider('crsr_real'), anthropicProvider('some-random-key-without-prefix')],
    () => listResult([model('composer-2', 'Composer 2'), model('claude-opus-5', 'Claude Opus 5')], 10, null),
    () => connResult(true, 5, null)
  );
  assert.equal(row.unknownPrefix, 1);
  assert.equal(row.findings.length, 0);
  assert.equal(row.discoveryResults.length, 2);
  assert.equal(row.connResults.length, 2);
});

test('detectProviderFromKey recognizes crsr_ but not anthropic sk-ant keys', () => {
  assert.ok(pm.detectProviderFromKey('crsr_fc6a4d56ca29e73893b242c4884c79254422590fd87facc8b708aceddbaac1ea'));
  assert.equal(pm.detectProviderFromKey('sk-ant-real-key'), null);
  assert.equal(pm.detectProviderFromKey('sk-ant-api03-xxxx-xxxx'), null);
});

// --- Liara JWT detection (synthetic JWTs only - no real key in repo) -------

function makeJwt(payloadObj) {
  const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url(payloadObj) + '.sig';
}

test('detectProviderFromKey: Liara JWT with type ai_key is recognized as Liara', () => {
  const d = pm.detectProviderFromKey(makeJwt({ key: '6aa591f572082194a8e02ad5', type: 'ai_key', iat: 1789235701 }));
  assert.ok(d, 'expected Liara detection');
  assert.equal(d.name, 'Liara AI');
  assert.equal(d.type, 'openai');
  assert.ok(d.hint.includes('ai.liara.ir'));
});

test('detectProviderFromKey: Liara JWT with wrong payload type is rejected', () => {
  assert.equal(pm.detectProviderFromKey(makeJwt({ key: 'abc', type: 'other' })), null);
  assert.equal(pm.detectProviderFromKey(makeJwt({ type: 'ai_key' })), null);
});

test('detectProviderFromKey: malformed JWTs yield null (2 segments, bad base64, garbage)', () => {
  assert.equal(pm.detectProviderFromKey('a.b'), null);
  assert.equal(pm.detectProviderFromKey('not-a-jwt.at.all'), null);
  assert.equal(pm.detectProviderFromKey('a.!!!!non-base64!!!!.c'), null);
  assert.equal(pm.detectProviderFromKey(''), null);
});

test('detectProviderFromKey: prefix table still wins over JWT fallback (crsr_)', () => {
  const d = pm.detectProviderFromKey('crsr_realkey');
  assert.equal(d.type, 'cursor');
});

console.log('provider-audit.test.cjs loaded OK');
