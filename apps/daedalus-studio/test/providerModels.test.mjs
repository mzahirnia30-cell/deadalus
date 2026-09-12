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

test('detectProviderFromKey: crsr_ key maps to Cursor with base URL', () => {
  const d = pm.detectProviderFromKey('crsr_fc6a4d56ca29e73893b242c4884c79254422590fd87facc8b708aceddbaac1ea');
  assert.equal(d.type, 'cursor');
  assert.equal(d.name, 'Cursor');
  assert.equal(d.baseUrl, 'https://api.cursor.com/v1');
  assert.ok(d.hint.length > 0);
});

test('detectProviderFromKey: trims surrounding whitespace before matching', () => {
  const d = pm.detectProviderFromKey('  crsr_abc  ');
  assert.equal(d?.type, 'cursor');
});

test('detectProviderFromKey: unknown prefixes, empty and non-string input yield null', () => {
  assert.equal(pm.detectProviderFromKey('sk-proj-abc123'), null);
  assert.equal(pm.detectProviderFromKey('gsk_somekey'), null);
  assert.equal(pm.detectProviderFromKey(''), null);
  assert.equal(pm.detectProviderFromKey('   '), null);
  assert.equal(pm.detectProviderFromKey(undefined), null);
  assert.equal(pm.detectProviderFromKey(null), null);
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
