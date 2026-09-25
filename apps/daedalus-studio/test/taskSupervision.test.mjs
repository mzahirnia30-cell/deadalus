// taskSupervision.test.mjs — the review-board contract (v1.12).
//
// The user's rule: no task reaches the user without several agents looking at
// it, and the honesty agent guarantees no lie slips through. Pinned here:
//   1. a "done" with no witness (result/plan/steps) is flagged, never green,
//   2. a success claim on a failed task is flagged (veritas contradiction),
//   3. a terminal task without a reason leaves the user blind -> flagged,
//   4. the full board writes the SAME stamp the report and register read.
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

const TMP = path.join(here, '.tmp-supervision');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  execSync(
    'npx tsc ../../src/renderer/services/taskRunner.ts ../../src/renderer/services/cognition/supervisors.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node',
    { cwd: TMP, stdio: 'pipe', timeout: 90_000 }
  );
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const { taskReport } = require(path.join(TMP, 'taskRunner.js'));
const { superviseTask, honestySupervisor, evidenceSupervisor, scopeSupervisor } = require(path.join(TMP, 'cognition/supervisors.js'));

const base = (over) => ({
  id: 't1', title: 'دیوار رویت', prompt: 'یک دیوار در رویت بساز', status: 'pending', ...over,
});

test('done without any witness is flagged — "done" is never the default', () => {
  const s = superviseTask(base({ status: 'done' }));
  assert.equal(s.summary, 'flagged');
  assert.ok(s.findings.some((f) => f.id === 'evidence' && f.verdict === 'flag'));
});

test('a success claim on a failed task is a veritas contradiction', () => {
  const t = base({ status: 'failed', result: 'انجام شد — موفق', note: 'خطای بیلد' });
  assert.equal(honestySupervisor(t).verdict, 'flag');
  assert.equal(superviseTask(t).summary, 'flagged');
});

test('failed without a reason is flagged — the user must know why', () => {
  const t = base({ status: 'failed' });
  assert.equal(evidenceSupervisor(t).verdict, 'flag');
});

test('an off-topic result is flagged by the scope supervisor', () => {
  const t = base({ status: 'done', result: 'abcdef ghijklm nopqrst uvwxyz', steps: 2 });
  assert.equal(scopeSupervisor(t).verdict, 'flag');
});

test('a witnessed, on-topic done is clean', () => {
  const t = base({ status: 'done', result: 'دیوار در رویت ساخته شد — ۱۲ متر', steps: 3 });
  const s = superviseTask(t);
  assert.equal(s.summary, 'clean');
  assert.ok(s.stamp.includes('✅'));
});

test('the report prints the same stamp — one truth for chat and register', () => {
  const bad = { ...base({ status: 'done' }), supervision: superviseTask(base({ status: 'done' })) };
  const report = taskReport([bad], 'build');
  assert.ok(report.includes(bad.supervision.stamp));
  assert.match(report, /ناظرتسک/);
});

test('task lifecycle runs the board and writes the verdict onto the task', () => {
  const store = read('src/renderer/stores/chatStore.ts');
  assert.match(store, /superviseTask/);
  assert.match(store, /supervision: superviseTask/);
});
