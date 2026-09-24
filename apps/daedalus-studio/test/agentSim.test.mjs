// agentSim.test.mjs — the v1.10 agent SIMULATOR (bug-hunting by execution).
// Runs the REAL runAgentLoop against a scripted model (answers are queued,
// not generated), so tool wiring, the ask_user channel, abort, the iteration
// budget and unknown-tool handling are exercised the way production runs them.
//
// The bundle step uses esbuild (ships with vite) — it loads the real loop
// source without type-checking its tsx import chain.
//
// Run: node --test test/agentSim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---- Bundle the REAL loop once for all scenarios ------------------------------
const { execFileSync } = require('node:child_process');
const outDir = path.join(root, 'dist-test', 'agentSim');
fs.mkdirSync(outDir, { recursive: true });
const bundleOut = path.join(outDir, 'agentLoop.cjs');
execFileSync(process.execPath, [
  path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  path.join(root, 'src/renderer/services/agentLoop.ts'),
  '--bundle', '--platform=node', '--format=cjs', '--outfile=' + bundleOut,
  '--log-level=error', '--loader:.css=empty',
], { cwd: root, stdio: 'pipe' });
const { runAgentLoop } = require(bundleOut);

// ---- The scripted model: answers from a queue of STRINGS ----------------------
let script = [];
function makeDeps() {
  return {
    provider: { type: 'openai', baseUrl: 'http://localhost:9', apiKey: 'k', model: 'sim-1' },
    streamChat: async (_cfg, _messages, onDelta) => {
      const text = script.shift();
      if (text === undefined) throw new Error('SIM: model script exhausted — the loop asked for a turn the scenario did not plan');
      onDelta(text); // full text in one delta (stream shape is not under test)
      return { content: text, model: 'sim-1', tokensUsed: 5 };
    },
  };
}
function reset(answers) { script = [...answers]; }

const noopCb = (over = {}) => ({
  onStep: () => {},
  onText: () => {},
  shouldStop: () => false,
  ...over,
});

// ---- Scenarios ----------------------------------------------------------------

test('sim: plain answer, no tool call — loop returns the text and stops', async () => {
  reset(['سلام، طراحی شد.']);
  const r = await runAgentLoop('طرح بده', [], 'SYS', makeDeps(), noopCb());
  assert.equal(r.content, 'سلام، طراحی شد.');
  assert.equal(r.steps.length, 0);
});

test('sim: one tool call → real tool runs (web needs the desktop bridge) → final answer', async () => {
  reset([
    'قبل از جستجو:\n```tool\n{"name":"web_search","args":{"query":"mvrdv dnb"}}\n```',
    'جواب نهایی با منبع.',
  ]);
  const r = await runAgentLoop('سرچ کن', [], 'SYS', makeDeps(), noopCb());
  assert.equal(r.content, 'جواب نهایی با منبع.');
  const begin = r.steps.find((s) => s.name === 'web_search' && s.ok === undefined);
  const end = r.steps.find((s) => s.name === 'web_search' && s.ok === false);
  assert.ok(begin, 'the run-begin step is streamed');
  assert.ok(end, 'the bridge-less failure is reported honestly (no fake results in Node)');
  assert.match(end.summary, /web_search failed/);
});

test('sim: unknown tool is reported honestly, loop continues to a real answer', async () => {
  reset([
    '```tool\n{"name":"no_such_tool","args":{}}\n```',
    'متوجه شدم — بدون آن ابزار: پاسخ.',
  ]);
  const r = await runAgentLoop('x', [], 'SYS', makeDeps(), noopCb());
  assert.equal(r.content, 'متوجه شدم — بدون آن ابزار: پاسخ.');
  const step = r.steps.find((s) => s.name === 'no_such_tool' && s.ok !== undefined);
  assert.ok(step, 'unknown-tool failure step recorded');
  assert.equal(step.ok, false);
  assert.match(step.detail, /Available tools/);
});

test('sim: ask_user parks the question, the resolver answer reaches the model', async () => {
  reset([
    '```tool\n{"name":"ask_user","args":{"question":"کدام نما؟","options":["آجری","شیشه‌ای"]}}\n```',
    'انتخاب تو: آجری — طراحی شد.',
  ]);
  const seen = [];
  const r = await runAgentLoop('طراحی کن', [], 'SYS', makeDeps(), noopCb({
    onAskUser: async (q) => {
      seen.push(q);
      return 'آجری';
    },
  }));
  assert.equal(seen.length, 1, 'one question reached the human channel');
  assert.equal(seen[0].question, 'کدام نما؟');
  assert.deepEqual(seen[0].options, ['آجری', 'شیشه‌ای']);
  assert.equal(r.content, 'انتخاب تو: آجری — طراحی شد.');
  const step = r.steps.find((s) => 'summary' in s && s.summary?.startsWith('پاسخ کاربر'));
  assert.ok(step, 'the human answer lands as a step');
});

test('sim: Stop requested between iterations throws aborted (Stop is honored)', async () => {
  reset([
    '```tool\n{"name":"memory_save","args":{"text":"a"}}\n```',
    'never reached',
  ]);
  let calls = 0;
  await assert.rejects(
    () => runAgentLoop('x', [], 'SYS', makeDeps(), noopCb({
      shouldStop: () => { calls += 1; return calls > 1; }, // first poll runs the tool, the next poll stops
    })),
    /aborted/,
    'Stop must abort the loop, not be swallowed'
  );
});

test('sim: iteration budget — budget-exhausted path forces one final answer', async () => {
  // Every answer is a tool call → the loop must hit MAX_ITERATIONS (8) and
  // still produce a final text from the last tool result (never dead-end).
  reset(Array.from({ length: 12 }, (_, i) => '```tool\n{"name":"memory_save","args":{"text":"n' + i + '"}}\n```'));
  const r = await runAgentLoop('حلقه بی‌نهایت؟', [], 'SYS', makeDeps(), noopCb());
  assert.ok(r.content && r.content.length > 0, 'final answer exists');
  assert.ok(r.steps.length >= 8, 'many tools ran, got ' + r.steps.length);
});

test('sim: taskRunner contract — agentQuestion/parseAgentQuestion round-trip', async () => {
  const bundleDir = path.dirname(bundleOut);
  const trPath = path.join(bundleDir, 'taskRunner.cjs');
  if (!fs.existsSync(trPath)) {
    execFileSync(process.execPath, [
      path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
      path.join(root, 'src/renderer/services/taskRunner.ts'),
      '--bundle', '--platform=node', '--format=cjs', '--outfile=' + trPath,
      '--log-level=error', '--loader:.css=empty',
    ], { cwd: root, stdio: 'pipe' });
  }
  const { agentQuestion, parseAgentQuestion } = require(trPath);
  const block = agentQuestion('کدام نما؟', ['آجری', 'آجری', 'شیشه‌ای', 'ب', 'پ', 'ت']);
  const q = parseAgentQuestion(block);
  assert.ok(q, 'block parses');
  assert.equal(q.question, 'کدام نما؟');
  assert.deepEqual(q.options, ['آجری', 'شیشه‌ای', 'ب', 'پ'], 'dedupe + cap at 4');
  assert.equal(parseAgentQuestion('no block here'), null, 'no block → null');
  assert.equal(parseAgentQuestion('```ask-user\n{"question":""}\n```'), null, 'empty question → null');
  assert.throws(() => agentQuestion('', ['a']), /non-empty question/, 'empty question fails loudly');
});

test('sim: chatStore contract — queue/ask wiring tokens exist in the store source', () => {
  const src = fs.readFileSync(path.join(root, 'src/renderer/stores/chatStore.ts'), 'utf8');
  const needs = [
    'pendingByConv', 'agentQuestion', 'queueMessage', 'answerAgentQuestion',
    'drainPending', 'onAskUser', 'askResolver',
  ];
  for (const n of needs) assert.ok(src.includes(n), 'store must wire ' + n);
});
