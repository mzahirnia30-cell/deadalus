// cognition.test.mjs — the cognition subsystem's pure logic: token-budget
// fitting, dedupe collapsing, the LRU cache, and the self-discrepancy rule.
//
// The durable database is NOT re-implemented here: db-smoke.test.mjs drives the
// shipped dist/main/db.js, so a hand-copied schema in this file could only drift
// away from what the app runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import * as fs from 'node:fs';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const here = path.dirname(url.fileURLToPath(import.meta.url));

// ---- TS sources are compiled on the fly via tsc transpile (no emit to src) --
const TMP = path.join(here, '.tmp-cognition');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  // electron.d.ts is the global Window augmentation, so `window.electronAPI`
  // resolves for modules that talk to the DB (same pattern as toolProtocol.test.mjs).
  execSync('npx tsc ../../src/renderer/services/cognition/tokenBudget.ts ../../src/renderer/services/cognition/dedupe.ts ../../src/renderer/services/cognition/contextCache.ts ../../src/renderer/services/cognition/selfDiscrepancy.ts ../../src/renderer/types/electron.d.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node', { cwd: TMP, stdio: 'pipe', timeout: 90_000 });
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const { assembleWithinBudget, estimateTokens } = require(path.join(TMP, 'tokenBudget.js'));
const { contentHash, isDuplicate, similarity, dedupeList } = require(path.join(TMP, 'dedupe.js'));
const { ContextCache } = require(path.join(TMP, 'contextCache.js'));
const { selectMode } = require(path.join(TMP, 'selfDiscrepancy.js'));

// ---- tokenBudget -----------------------------------------------------------
test('tokenBudget: fits sections within budget, trims lowest priority first', () => {
  const big = 'x'.repeat(4000);
  const out = assembleWithinBudget([
    { key: 'core', text: big, priority: 9, minTokens: 50 },
    { key: 'extras', text: 'y'.repeat(4000), priority: 1, minTokens: 0 },
  ], 400);
  assert.equal(out.totalTokens <= out.budget + 5, true, 'total within budget (small slack for markers)');
  const extras = out.sections.find((s) => s.key === 'extras');
  assert.equal(extras?.truncated, true, 'extras got truncated');
});

test('tokenBudget: minTokens protects critical sections', () => {
  const out = assembleWithinBudget([
    { key: 'a', text: 'a'.repeat(2000), priority: 5, minTokens: 100 },
    { key: 'b', text: 'b'.repeat(2000), priority: 1, minTokens: 0 },
  ], 300);
  const a = out.sections.find((s) => s.key === 'a');
  assert.equal(a.tokens >= 100, true, 'section a kept at least its minTokens');
});

test('tokenBudget: estimateTokens is positive and monotonic', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcd') >= 1, true);
  assert.equal(estimateTokens('x'.repeat(800)) > estimateTokens('x'.repeat(400)), true);
});

// ---- dedupe ----------------------------------------------------------------
test('dedupe: identical content hashes collapse (whitespace/quote-insensitive)', () => {
  const a = 'طرح  ویلا\n 250 متر';
  const b = 'طرح ویلا 250 متر';
  assert.equal(contentHash(a), contentHash(b));
});

const m = require(path.join(TMP, 'dedupe.js'));
const rememberFn = m.remember;

test('dedupe: isDuplicate + remember works with a shared Set', () => {
  const seen = new Set();
  rememberFn('hello world tool result', seen);
  assert.equal(isDuplicate('hello world tool result', seen), true);
  assert.equal(isDuplicate('totally different content', seen), false);
});

test('dedupe: similarity catches near-duplicates, dedupeList keeps unique order', () => {
  assert.equal(similarity('طراحی نمای برج شیشه‌ای مدرن', 'طراحی نمای برج شیشه ای مدرن') > 0.6, true);
  const list = [
    'first unique answer',
    'first unique answer',           // exact dup
    'first unique answer again!',    // near dup (high jaccard)
    'completely other topic about structural spans in concrete',
  ];
  const out = dedupeList(list, 0.9);
  assert.equal(out.length >= 2, true);
  assert.equal(out[0], 'first unique answer');
});

// ---- contextCache ----------------------------------------------------------
test('contextCache: LRU get/put, TTL expiry, byte cap', async () => {
  const c = new ContextCache();
  c.set('k1', 'value one');
  c.set('k2', 'value two');
  assert.equal(c.get('k1'), 'value one');
  assert.equal(c.get('k2'), 'value two');
  assert.equal(c.get('missing'), null);
  // TTL: monkey-patch ts by re-reading internals via a tiny ttl
  const c2 = new ContextCache();
  c2.set('k', 'v');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(c2.get('k', 5), null, 'expired entry returns null');
  // eviction: maxEntries=200 enforced via size
  for (let i = 0; i < 220; i++) c.set('k' + i, 'v' + i);
  assert.equal(c.size <= 200, true, 'cache respects max entries');
});

// ---- self-discrepancy: the shipped rule, not a copy of it -------------------
test('selfDiscrepancy: a duty gap outranks an aspiration gap, and thresholds hold', () => {
  const table = [
    // idealGap, oughtGap, expected mode
    [0.9, 0.0, 'growth'],
    [0.9, 0.2, 'vigilance'], // ought wins outright
    [0.1, 0.19, 'stable'],
    [0.3, 0.0, 'growth'],   // threshold is inclusive
    [0.29, 0.0, 'stable'],
    [0.0, 0.2, 'vigilance'],
    [0.0, 0.0, 'stable'],
  ];
  for (const [idealGap, oughtGap, expected] of table) {
    assert.equal(selectMode(idealGap, oughtGap), expected, `ideal=${idealGap} ought=${oughtGap}`);
  }
});
