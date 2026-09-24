// Focused tests for the pure provider-credential and model-catalog logic
// (src/main/providerModels.ts) — compiled on the fly to CJS for node:test.
// Run: node --test test/providerModels.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..'); // apps/daedalus-studio
const SRC = path.join(ROOT, 'src', 'main', 'providerModels.ts');
const OUT = path.join(ROOT, 'test', '.tmp-provider-models');

rmSync(OUT, { recursive: true, force: true });
// package.json declares "type": "commonjs", so the emitted .js is CJS and require() works.
execSync(`npx tsc "${SRC}" --outDir "${OUT}" --skipLibCheck --target es2020 --module commonjs`, {
  cwd: ROOT,
  stdio: 'pipe',
});
const require = createRequire(import.meta.url);
const pm = require(path.join(OUT, 'providerModels.js'));

// The one detection contract for this module. Prefixed keys map by prefix; a
// JWT maps only when its claims actually match Liara's `{type:'ai_key', key}`,
// and an unattributable JWT is reported as such instead of guessing a vendor.
const jwt = (payload) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(payload) + '.sig';
};

test('detectProviderFromKey: one table for prefixes, JWTs and junk', () => {
  const cases = [
    // input, expected name (null = nothing recognized), host the detection points at
    ['crsr_fc6a4d56ca29e73893b242c4884c79254422590fd87facc8b708aceddbaac1ea', 'Cursor', 'api.cursor.com'],
    ['  crsr_abc  ', 'Cursor', 'api.cursor.com'], // whitespace is trimmed
    [jwt({ key: '6aa591f572082194a8e02ad5', type: 'ai_key', iat: 1789235701 }), 'Liara AI', 'ai.liara.ir'],
    [jwt({ key: 'abc', type: 'other' }), 'JWT-style key', 'api.kilo.ai'],
    [jwt({ type: 'ai_key' }), 'JWT-style key', 'api.kilo.ai'], // claim without a key
    // `sk-` is shared by OpenAI, DeepSeek, TensorX and Kilo, so the rule names
    // the candidates instead of guessing one vendor — and points at TensorX first
    // because that is this workspace's own gateway.
    ['sk-proj-abc123', 'sk- key (provider not stated)', 'api.tensorx.ai'],
    ['gsk_somekey', null],
    ['a.b', null],
    ['not-a-jwt.at.all', null],
    ['a.!!!!non-base64!!!!.c', null],
    ['', null],
    ['   ', null],
    [undefined, null],
    [null, null],
  ];
  for (const [input, name, host] of cases) {
    const d = pm.detectProviderFromKey(input);
    assert.equal(d && d.name, name, 'input: ' + String(input).slice(0, 40));
    if (!name) continue;
    assert.equal(d.type, name === 'Cursor' ? 'cursor' : 'openai');
    assert.ok(d.hint.length > 0, 'a detection must explain itself');
    assert.ok((d.baseUrl || '') + d.hint, 'a detection carries a base URL or an explanation');
    assert.ok(((d.baseUrl || '') + d.hint).includes(host), name + ' should point at ' + host);
    // A key that is not a Liara ai_key must never claim to be one.
    if (name === 'JWT-style key') assert.ok(!d.hint.includes('Liara AI key detected'));
  }
});

test('parseModelList: Cursor items shape, AUTO first, displayNames kept', () => {
  const body = {
    items: [
      { id: 'composer-2', displayName: 'Composer 2', aliases: ['composer-latest'] },
      { id: 'claude-4.6-sonnet-thinking', displayName: 'Claude 4.6 Sonnet (Thinking)' },
    ],
  };
  const models = pm.parseModelList(body, { includeAuto: true });
  assert.equal(models.length, 3);
  assert.equal(models[0].id, 'auto');
  assert.ok(models[0].displayName.includes('AUTO'));
  assert.deepEqual(models[1], { id: 'composer-2', displayName: 'Composer 2' });
  assert.deepEqual(models[2], { id: 'claude-4.6-sonnet-thinking', displayName: 'Claude 4.6 Sonnet (Thinking)' });
});

test('parseModelList: includeAuto false omits the AUTO entry', () => {
  const models = pm.parseModelList({ items: [{ id: 'composer-2', displayName: 'Composer 2' }] });
  assert.deepEqual(models, [{ id: 'composer-2', displayName: 'Composer 2' }]);
});

test('parseModelList: OpenAI data shape maps ids without display names', () => {
  const models = pm.parseModelList({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }] });
  assert.deepEqual(models, [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }]);
});

test('parseModelList: Anthropic display_name is honored', () => {
  const models = pm.parseModelList({ data: [{ id: 'claude-4-sonnet', display_name: 'Claude 4 Sonnet' }] });
  assert.deepEqual(models, [{ id: 'claude-4-sonnet', displayName: 'Claude 4 Sonnet' }]);
});

test('parseModelList: dedupes by id, drops id-less entries, trims ids', () => {
  const body = {
    data: [{ id: ' m1 ' }, { id: 'm1', displayName: 'Dup' }, { displayName: 'No id' }, null, 'junk'],
  };
  const models = pm.parseModelList(body);
  assert.deepEqual(models, [{ id: 'm1' }]);
});

test('parseModelList: a catalog entry named auto cannot shadow the AUTO entry', () => {
  const models = pm.parseModelList({ data: [{ id: 'auto' }, { id: 'composer-2' }] }, { includeAuto: true });
  assert.equal(models.filter((m) => m.id === 'auto').length, 1);
  assert.equal(models[0].displayName.includes('AUTO'), true);
});

test('parseModelList: empty, malformed and hostile bodies yield an empty list', () => {
  assert.deepEqual(pm.parseModelList({}), []);
  assert.deepEqual(pm.parseModelList({ items: [] }), []);
  assert.deepEqual(pm.parseModelList({ items: 'not-an-array' }), []);
  assert.deepEqual(pm.parseModelList(null), []);
  assert.deepEqual(pm.parseModelList('garbage'), []);
  assert.deepEqual(pm.parseModelList(42), []);
});

test('parseModelList: displayName equal to the id is dropped', () => {
  const models = pm.parseModelList({ data: [{ id: 'gpt-4o', displayName: 'gpt-4o' }] });
  assert.deepEqual(models, [{ id: 'gpt-4o' }]);
});

test('exports: network-block message is shared, not duplicated per caller', () => {
  assert.equal(typeof pm.CURSOR_NETWORK_BLOCK_MSG, 'string');
  assert.ok(pm.CURSOR_NETWORK_BLOCK_MSG.includes('403'));
});
