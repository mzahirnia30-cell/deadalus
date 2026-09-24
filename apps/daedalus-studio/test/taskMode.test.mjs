// taskMode.test.mjs — the Task-mode contract (Plan · Build · Plan+Build).
//
// Task mode is what turns a brief into work the agent defines for itself, so the
// promises worth locking are: the mode→phase table, the decompose parser (and its
// honest fallback when a model ignores the format), the per-phase directive, the
// suggestion parser with its deterministic fallback, and the progress arithmetic
// the panel renders. Pure logic only — the TS source is compiled on the fly, the
// same pattern toolProtocol.test.mjs uses.
// Run: node --test test/taskMode.test.mjs
'use strict';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { rmSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src', 'renderer', 'services', 'taskRunner.ts');
const OUT = path.join(ROOT, 'test', '.tmp-taskmode');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync(
  'npx tsc ' + JSON.stringify(SRC) + ' --outDir ' + JSON.stringify(OUT) +
  ' --skipLibCheck --target es2020 --module commonjs --esModuleInterop --moduleResolution node',
  { cwd: ROOT, stdio: 'pipe' },
);

const req = createRequire(import.meta.url);
const t = req(path.join(OUT, 'taskRunner.js'));

const task = (over = {}) => ({ id: 't1', title: 'Draw the plan', prompt: 'Draw the plan', status: 'pending', ...over });
const envelope = (rows) => t.parseTasks(rows.join('\n'), 'BRIEF TEXT');

test('each mode runs its own phases, in order', () => {
  const table = [
    ['plan', ['plan']],
    ['build', ['build']],
    ['plan+build', ['plan', 'build']],
  ];
  for (const [mode, phases] of table) {
    assert.deepEqual(t.phasesFor(mode), phases, `${mode} phases`);
  }
  assert.equal(t.DEFAULT_TASK_MODE, 'plan+build', 'the efficient path is the default');
  assert.equal(t.TASK_MODES.length, 3, 'exactly three modes are offered');
});

test('the decompose prompt asks for a bounded, fenced task list', () => {
  const p = t.decomposePrompt('ویلای دوطبقه ۲۵۰ متر در نوشهر');
  assert.match(p, /ویلای دوطبقه ۲۵۰ متر در نوشهر/, 'the brief is carried verbatim');
  assert.match(p, /```tasks/, 'the output format is explicit');
  assert.match(p, new RegExp('AT MOST ' + t.MAX_TASKS), 'the size is stated');
});

test('the decompose parser reads the format it asks for — and says when it did not', () => {
  const cases = [
    ['fenced JSON',
      ['```tasks', '[{"title":"Take the brief","prompt":"Extract the numbers"},{"title":"Model it","prompt":"Build the model"}]', '```'],
      { parsed: true, count: 2, first: 'Take the brief' }],
    ['plain JSON array',
      ['[{"title":"One","prompt":"Do one"}]'],
      { parsed: true, count: 1, first: 'One' }],
    ['numbered list',
      ['1. Take the brief', '2. Model it', '3. Check it'],
      { parsed: true, count: 3, first: 'Take the brief' }],
    ['bulleted list',
      ['- Take the brief', '- Model it'],
      { parsed: true, count: 2, first: 'Take the brief' }],
    ['a model that just talks',
      ['Sure! Here is my thinking about your villa project in great detail.'],
      // The fallback task comes from the BRIEF, never from the chatter.
      { parsed: false, count: 1, first: 'BRIEF TEXT' }],
    ['an empty list',
      ['```tasks', '[]', '```'],
      { parsed: false, count: 1, first: 'BRIEF TEXT' }],
  ];
  for (const [label, lines, want] of cases) {
    const out = envelope(lines);
    assert.equal(out.parsed, want.parsed, `${label}: parsed`);
    assert.equal(out.tasks.length, want.count, `${label}: count`);
    if (want.first) assert.match(out.tasks[0].title, new RegExp(want.first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${label}: first title`);
    // A task must always be self-contained: the prompt is never empty.
    for (const task of out.tasks) assert.ok(task.prompt.trim().length > 0, `${label}: empty prompt`);
  }
});

test('an unparseable brief still runs, as exactly one honest task', () => {
  const tasks = t.singleTask('ویلای دوطبقه ۲۵۰ متر در نوشهر. با استخر.');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, 'pending');
  assert.equal(tasks[0].prompt, 'ویلای دوطبقه ۲۵۰ متر در نوشهر. با استخر.', 'the whole brief is the prompt');
  assert.match(tasks[0].title, /^ویلای دوطبقه ۲۵۰ متر در نوشهر/, 'the title is the first clause');
});

test('more tasks than the cap are cut, not silently truncated mid-item', () => {
  const many = Array.from({ length: 20 }, (_, i) => `- Task number ${i + 1}`).join('\n');
  const out = t.parseTasks(many, 'brief');
  assert.equal(out.tasks.length, t.MAX_TASKS);
  assert.equal(out.parsed, true);
  assert.equal(out.tasks[t.MAX_TASKS - 1].title, `Task number ${t.MAX_TASKS}`);
});

test('a plan directive plans and forbids execution; a build directive executes the plan', () => {
  const plan = t.taskDirective('plan', task({ title: 'Take the brief' }), 'ORIGINAL');
  assert.match(plan, /PLAN PHASE/);
  assert.match(plan, /execute nothing/i);
  assert.match(plan, /Take the brief/);
  assert.match(plan, /ORIGINAL/, 'the original brief is available to the planner');

  const build = t.taskDirective('build', task({ title: 'Take the brief', plan: 'STEP 1: read the plan' }));
  assert.match(build, /BUILD PHASE/);
  assert.match(build, /STEP 1: read the plan/, 'the approved plan is handed to the builder');
  assert.match(build, /```suggestions/, 'the builder is asked for clickable next steps');
  assert.doesNotMatch(build, /ORIGINAL/, 'the builder gets the task, not a second copy of the brief');
});

test('suggestions parse from the format we ask for, and never leak into the answer', () => {
  const withJson = t.parseSuggestions('پلان آماده است.\n```suggestions\n["اجرا در رویت","خروجی PDF","مقایسه با سناریوی دوم"]\n```');
  assert.deepEqual(withJson.suggestions, ['اجرا در رویت', 'خروجی PDF', 'مقایسه با سناریوی دوم']);
  assert.equal(withJson.body, 'پلان آماده است.', 'the block is removed from the body');

  const withList = t.parseSuggestions('Done.\n```suggestions\n- Run it in Revit\n- Export the sheets\n```');
  assert.deepEqual(withList.suggestions, ['Run it in Revit', 'Export the sheets']);

  const none = t.parseSuggestions('Just an answer with no block.');
  assert.deepEqual(none.suggestions, []);
  assert.equal(none.body, 'Just an answer with no block.');

  const capped = t.parseSuggestions('x\n```suggestions\n["a","b","c","d","e","f"]\n```');
  assert.equal(capped.suggestions.length, t.MAX_SUGGESTIONS, 'at most four are offered');
});

test('the fallback suggestions are 2–4, follow from the run, and never repeat', () => {
  const failed = [task({ status: 'failed', title: 'Import the drawings' }), task({ id: 't2', status: 'done' })];
  const out = t.fallbackSuggestions(failed, { designed: true, revitReady: true });
  assert.ok(out.length >= 2 && out.length <= t.MAX_SUGGESTIONS, `count ${out.length}`);
  assert.equal(new Set(out).size, out.length, 'no duplicates');
  assert.ok(out.some((s) => /Import the drawings/.test(s)), 'a failed task is named');
  assert.ok(out.some((s) => /Revit/.test(s)), 'a design run offers the Revit step');
  for (const s of out) assert.ok(s.trim().length > 8, `"${s}" is too vague to click`);
});

test('progress arithmetic counts every terminal state, never only "done"', () => {
  const rows = [
    [[], { total: 0, pct: 0, done: 0, failed: 0, blocked: 0, active: 0 }],
    [[task({ status: 'pending' })], { total: 1, pct: 0, done: 0, active: 0 }],
    [[task({ status: 'planning' })], { total: 1, pct: 0, active: 1 }],
    [[task({ status: 'building' }), task({ id: 't2', status: 'done' })], { total: 2, pct: 50, done: 1, active: 1 }],
    [[task({ status: 'done' }), task({ id: 't2', status: 'failed' }), task({ id: 't3', status: 'blocked' })], { total: 3, pct: 100, done: 1, failed: 1, blocked: 1 }],
  ];
  for (const [tasks, want] of rows) {
    const p = t.taskProgress(tasks);
    for (const [key, value] of Object.entries(want)) assert.equal(p[key], value, `${key} for ${tasks.length} tasks`);
    assert.ok(p.labelFa.includes(String(p.total)), 'the Persian label carries the total');
  }
});

test('the closing report marks failures as failures', () => {
  const tasks = [
    task({ status: 'done', title: 'Take the brief', steps: 3 }),
    task({ id: 't2', status: 'blocked', title: 'Read the folder', note: 'مجوز خاموش است' }),
  ];
  const report = t.taskReport(tasks, 'plan+build');
  assert.match(report, /plan \+ build/i, 'the mode is named');
  assert.match(report, /Take the brief/);
  assert.match(report, /مجوز خاموش است/, 'the blocked reason is shown');
  assert.match(report, /اجرا نشده/, 'the report says outright that blocked work did not run');
  assert.match(report, /⛔/, 'blocked is not rendered as done');
});

test('Stop is instant during slow plan/decompose calls (raceStop)', () => {
  const store = readFileSync(path.join(ROOT, 'src', 'renderer', 'stores', 'chatStore.ts'), 'utf8');
  // The stop switch must race every NON-stream model call — without it, Stop
  // during a plan call waited for the provider answer or the 5-minute timeout.
  assert.match(store, /const raceStop = /, 'raceStop helper exists');
  assert.match(store, /await raceStop\(convId, api\.aiChat\(provider, \[\{ role: 'user', content: decomposePrompt/,
    'decompose races the stop switch');
  assert.match(store, /await raceStop\(convId, api\.aiChat\(provider, \[/,
    'plan races the stop switch');
  assert.match(store, /stopRequested\) \{\s*\n\s*finishAssistantTurn\(convId, \{ content: 'متوقف شد — اجرا قبل از شروع تسکها لغو شد\.'/,
    'a stop during decompose reports honestly, not as a failure');
  // Clear must clear the task panel too — a fresh chat showing the previous
  // run's failed tasks is a reported UI bug.
  assert.match(store, /updateConversation\(activeId, \{ messages: \[\], tasks: \[\] \}\)/,
    'clearActive drops the task panel with the messages');
});

test('the pure layer is stateless across calls', () => {
  const brief = 'ویلا ۲۰۰ متر';
  const a = t.singleTask(brief);
  const b = t.singleTask(brief);
  assert.equal(a[0].title, b[0].title);
  assert.equal(a[0].prompt, b[0].prompt);
  assert.notEqual(a[0].id, b[0].id, 'ids are unique per task, not a cache');
});
