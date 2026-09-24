// experienceLoop.test.mjs — the experiential learning loop's executable contract.
//
// The loop was dead for three releases: reflect()/learnFromFeedback() existed but
// nothing called them, so the lessons table stayed empty and every "learned
// rules" block in the prompt compiled to "". This test pins the two halves:
//   A. the modules themselves (what becomes a rule, what is stored),
//   B. the wiring in agentLoop (both writes are CALLED, on every exit path) and
//      the guarantee that a hostile/broken DB can never break a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import * as fs from 'node:fs';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const here = path.dirname(url.fileURLToPath(import.meta.url));

// ---- Compile the real TS sources (tsc transpile into a scratch dir) ----------
const TMP = path.join(here, '.tmp-experience');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  execSync(
    'npx tsc ../../src/renderer/services/cognition/experienceLearning.ts ../../src/renderer/services/cognition/ruleLearning.ts ../../src/renderer/services/cognition/memoryHierarchy.ts ../../src/renderer/services/cognition/dbClient.ts ../../src/renderer/types/electron.d.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node',
    { cwd: TMP, stdio: 'pipe', timeout: 90_000 }
  );
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const { reflect, deriveRules } = require(path.join(TMP, 'experienceLearning.js'));
const { extractRule, learnFromFeedback } = require(path.join(TMP, 'ruleLearning.js'));
const { compileMemoryBlock } = require(path.join(TMP, 'memoryHierarchy.js'));

// ---- A recording DB stub (the renderer talks to window.electronAPI.dbOp) -----
let calls = [];
let failOps = new Set();
let lessonRows = [];

function installDb({ fail = [], lessons = [] } = {}) {
  calls = [];
  failOps = new Set(fail);
  lessonRows = lessons;
  global.window = {
    electronAPI: {
      dbOp: async (op, payload) => {
        calls.push({ op, payload });
        if (failOps.has(op)) return { ok: false, error: 'stub: ' + op + ' failed' };
        if (op === 'lesson/list') return { ok: true, data: lessonRows };
        return { ok: true, data: { id: 'stub' } };
      },
    },
  };
}

const opsOf = (op) => calls.filter((c) => c.op === op);

// ---- A. rule extraction ------------------------------------------------------
test('extractRule: a correction, a reinforcement, or nothing', () => {
  const neg = extractRule('نه، این غلط بود — دیوار را از لبه شروع کن', 'design_execute روی دیوار');
  assert.equal(neg.kind, 'correction');
  assert.match(neg.rule, /^اجتناب:/, 'a correction must be phrased as an avoidance rule');

  assert.equal(extractRule('No, wrong — use the metric family', 'x').kind, 'correction');

  const pos = extractRule('عالیه، همین درست بود', 'چیدمان اتاق‌ها را درست کرد');
  assert.equal(pos.kind, 'reinforce');
  assert.match(pos.rule, /تکرار این رفتار/, 'praise must reinforce the last action');

  assert.equal(extractRule('همیشه واحدها را متر بگیر', 'walls').kind, 'correction');
  assert.equal(extractRule('یک پنجره در ضلع شمالی اضافه کن', 'x').kind, 'none');
  assert.equal(extractRule('', 'x').kind, 'none');
});

test('deriveRules: observed tool failures become durable rules', () => {
  const base = { runId: 'r1', task: 't', status: 'done', toolsUsed: [], toolsFailed: [], userComplaint: false };
  assert.equal(deriveRules({ ...base }).length, 0, 'a clean run teaches nothing new');
  assert.match(deriveRules({ ...base, toolsFailed: ['web_search'] })[0], /web_search/);
  assert.match(deriveRules({ ...base, toolsFailed: ['revit_create_wall'] })[0], /revit_create_wall/);
  assert.match(deriveRules({ ...base, toolsFailed: ['design_execute'] })[0], /design_execute/);
  const noTools = deriveRules({ ...base, status: 'error' });
  assert.equal(noTools.length, 1, 'an error with no tool use points at routing');
  assert.match(noTools[0], /ابزار مناسب/);
});

// ---- B. persistence: only what really landed counts --------------------------
test('reflect: lessons land with source "self" and tool stats are recorded', async () => {
  installDb();
  const rules = await reflect({
    runId: 'run_1', task: 'ساخت دیوار', status: 'done',
    toolsUsed: ['web_search', 'design_execute'], toolsFailed: ['web_search'], userComplaint: false,
  });
  const lessons = opsOf('lesson/upsert');
  assert.equal(lessons.length, rules.length, 'every returned rule must be a stored rule');
  assert.ok(lessons.length >= 1, 'a failed tool must produce a lesson');
  assert.ok(lessons.every((l) => l.payload.source === 'self'), 'run-derived lessons are self-sourced');

  const skills = opsOf('skill/record');
  assert.deepEqual(skills.map((s) => s.payload.skill).sort(), ['design_execute', 'web_search'],
    'each distinct tool is recorded once');
  assert.ok(skills.every((s) => s.payload.win === false), 'a run with a failure is not a win');
});

test('reflect: a clean run records wins and returns no new lessons', async () => {
  installDb();
  const rules = await reflect({
    runId: 'run_2', task: 't', status: 'done',
    toolsUsed: ['memory_save'], toolsFailed: [], userComplaint: false,
  });
  assert.deepEqual(rules, []);
  assert.deepEqual(opsOf('lesson/upsert'), [], 'nothing to teach in a clean run');
  assert.equal(opsOf('skill/record')[0].payload.win, true, 'a clean tool run is a win');
});

test('reflect/learnFromFeedback never claim a lesson the DB refused', async () => {
  installDb({ fail: ['lesson/upsert'] });
  const rules = await reflect({
    runId: 'r', task: 't', status: 'done', toolsUsed: [], toolsFailed: ['web_search'], userComplaint: false,
  });
  assert.deepEqual(rules, [], 'a refused write must not be reported as learned');
  assert.equal(await learnFromFeedback('نه، اشتباه بود', 'چیدمان'), null,
    'feedback that could not be stored must not be claimed');
});

test('learnFromFeedback: a user correction is stored once, sourced "user"', async () => {
  installDb();
  const rule = await learnFromFeedback('نه، اشتباهه — از لبه شروع کن', 'design_execute');

// ---- C. the wiring in agentLoop (the part that was missing since v1.4) -------
const loopSrc = fs.readFileSync(path.join(here, '..', 'src', 'renderer', 'services', 'agentLoop.ts'), 'utf8');

test('agentLoop actually CALLS the learning modules (import-only was the bug)', () => {
  assert.match(loopSrc, /await learnFromFeedback\(userText, lastAction\)/,
    'user feedback must be routed into rule learning');
  for (const status of ['done', 'error', 'stopped']) {
    assert.match(loopSrc, new RegExp(`await reflectOnRun\\('${status}'\\)`),
      `a run that ends "${status}" must still be reflected on`);
  }
  assert.match(loopSrc, /import \{ reflect, type RunExperience \} from '\.\/cognition\/experienceLearning'/,
    'the reflection module must be imported from the cognition layer');
  // Both writes are additive: neither may throw out of the loop.
  assert.match(loopSrc, /catch \{ \/\* feedback learning is additive/, 'feedback learning must be guarded');
  assert.match(loopSrc, /catch \{ \/\* reflection is additive/, 'reflection must be guarded');
});

// Bundle the REAL loop once (the same way agentSim does) and drive it against a
// hostile DB — the learning writes must be invisible to the answer.
const { execFileSync } = require('node:child_process');
const outDir = path.join(here, '..', 'dist-test', 'experienceLoop');
fs.mkdirSync(outDir, { recursive: true });
const bundleOut = path.join(outDir, 'agentLoop.cjs');
execFileSync(process.execPath, [
  path.join(here, '..', 'node_modules', 'esbuild', 'bin', 'esbuild'),
  path.join(here, '..', 'src/renderer/services/agentLoop.ts'),
  '--bundle', '--platform=node', '--format=cjs', '--outfile=' + bundleOut,
  '--log-level=error', '--loader:.css=empty',
], { cwd: path.join(here, '..'), stdio: 'pipe' });
const { runAgentLoop, setFullHistoryProvider } = require(bundleOut);

const deps = (text) => ({
  provider: { type: 'openai', baseUrl: 'http://localhost:9', apiKey: 'k', model: 'hostile-1' },
  streamChat: async (_cfg, _m, onDelta) => { onDelta(text); return { content: text, model: 'hostile-1', tokensUsed: 3 }; },
});
const cb = (over = {}) => ({ onStep: () => {}, onText: () => {}, shouldStop: () => false, ...over });

test('a broken DB cannot break the run, and no unpersisted lesson is claimed', async () => {
  global.window = { electronAPI: { dbOp: () => { throw new Error('db exploded'); } } };
  setFullHistoryProvider(() => []);
  const r = await runAgentLoop('نه، اشتباه بود', [], 'SYS', deps('پاسخ نهایی'), cb());
  assert.equal(r.content, 'پاسخ نهایی', 'the answer must survive a hostile DB');
  assert.equal(r.steps.filter((s) => (s.summary || '').includes('🧠')).length, 0,
    'a write that failed must never be reported as learned');
});

test('Stop still aborts when the learning hook is active', async () => {
  global.window = { electronAPI: { dbOp: () => { throw new Error('db exploded'); } } };
  await assert.rejects(() => runAgentLoop('x', [], 'SYS', deps('never'), { ...cb(), shouldStop: () => true }), /aborted/);
});

test('a live DB turns a correction into a visible, stored rule (loop is alive)', async () => {
  const writes = [];
  global.window = {
    electronAPI: {
      dbOp: async (op, payload) => { writes.push({ op, payload }); return { ok: true, data: { id: 'r1' } }; },
    },
  };
  setFullHistoryProvider(() => [{ role: 'assistant', content: 'چیدمان قبلی', steps: [{ name: 'design_execute', summary: 'design_execute روی نقشه' }] }]);
  const seen = [];
  await runAgentLoop('نه، این غلط بود — از لبه شروع کن', [], 'SYS', deps('باشد'), cb({ onStep: (s) => seen.push(s) }));
  const note = seen.find((s) => (s.summary || '').includes('🧠 از بازخورد تو قانون ساختم'));
  assert.ok(note, 'the captured rule must be surfaced in the run panel');
  assert.match(note.summary, /design_execute روی نقشه/, 'the rule must cite the action being corrected');
  const lesson = writes.find((w) => w.op === 'lesson/upsert');
  assert.ok(lesson, 'the rule must reach the lessons table');
  assert.equal(lesson.payload.source, 'user');
  assert.equal(writes.filter((w) => w.op === 'run/start').length, 1, 'the run is still recorded');
});

  assert.ok(rule && rule.startsWith('اجتناب:'), 'the rule is returned when stored');
  const lessons = opsOf('lesson/upsert');
  assert.equal(lessons.length, 1, 'exactly one write per turn');
  assert.equal(lessons[0].payload.source, 'user');
  assert.equal(opsOf('skill/record').length, 0, 'feedback is not a skill outcome');
});

test('the loop closes: stored lessons compile back into the prompt block', async () => {
  installDb({ lessons: [{ id: 1, rule: 'قبل از revit اتصال را چک کن', weight: 2, source: 'self', hits: 0, created_at: 0, last_hit: null }] });
  const block = await compileMemoryBlock();
  assert.match(block, /قوانین آموخته‌شده/, 'the memory block header must exist');
  assert.match(block, /- \[w2\.0\] قبل از revit اتصال را چک کن/, 'the stored rule must reach the prompt');
});

