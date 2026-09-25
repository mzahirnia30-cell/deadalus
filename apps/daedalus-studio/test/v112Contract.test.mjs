/**
 * Contract test for v1.12 capabilities:
 *   1. Fullstack C# & Revit agent registry & build contract
 *   2. Voice Relay Bridge contract (local formulator envelope, fallback on failure)
 *   3. Honesty Supervisor & Veritas task auditing
 *   4. Hugging Face Skill & Dataset Hub client (binary safety & size caps)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

// The sources are TypeScript inside a CJS package, so node cannot import them
// natively — bundle the four modules once with esbuild (ships with vite), the
// same pattern test/agentSim.test.mjs uses for the agent loop.
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = [
  "export { AGENT_TEAM } from " + JSON.stringify(path.join(root, 'src/renderer/services/agentRegistry.ts')) + ';',
  "export { relayVoiceTurn } from " + JSON.stringify(path.join(root, 'src/renderer/services/voiceRelay.ts')) + ';',
  "export { honestySupervisor, evidenceSupervisor, scopeSupervisor, superviseTask } from " + JSON.stringify(path.join(root, 'src/renderer/services/cognition/supervisors.ts')) + ';',
  "export { installSkill, pullDataset, searchHub, isValidRepo } from " + JSON.stringify(path.join(root, 'src/main/skillHub.ts')) + ';',
].join('\n');
const bundleOut = path.join(os.tmpdir(), 'v112-contract-bundle.cjs');
const esb = spawnSync(process.execPath, [path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild'),
  '--bundle', '--platform=node', '--format=cjs', '--outfile=' + bundleOut,
  '--log-level=error', '--loader:.css=empty', '--external:electron',
], { cwd: root, input: entry, stdio: ['pipe', 'pipe', 'pipe'] });
if (esb.status !== 0) throw new Error('esbuild bundle failed: ' + String(esb.error || '') + String(esb.stderr || ''));
const {
  AGENT_TEAM, relayVoiceTurn,
  honestySupervisor, evidenceSupervisor, scopeSupervisor, superviseTask,
  installSkill, pullDataset, searchHub, isValidRepo,
} = require(bundleOut);

test('1. Fullstack C# & Revit agent registry', () => {
  const csharpAgent = AGENT_TEAM.find((a) => a.id === 'csharp-fullstack');
  assert.ok(csharpAgent, 'csharp-fullstack agent must be registered in AGENT_TEAM');
  assert.equal(csharpAgent.kind, 'code');
  assert.equal(csharpAgent.source, '.agents/skills/csharp-fullstack-revit');
  assert.equal(csharpAgent.enabled, true);
  // build contract: real dotnet commands and an honest test policy
  const cmds = csharpAgent.plan.map((st) => st.cmd || '').join('\n');
  assert.match(cmds, /dotnet --version/);
  assert.match(cmds, /dotnet build/);
  assert.match(csharpAgent.mission, /NO_TEST_PROJECT/);
  // both linked skill files exist on disk (C# fullstack + Higgsfield → Revit)
  assert.ok(fs.existsSync(path.join(root, '../../.agents/skills/csharp-fullstack-revit/SKILL.md')));
  assert.ok(fs.existsSync(path.join(root, '../../.agents/skills/higgsfield-3d-revit/SKILL.md')));
});

test('2. Voice Relay Bridge — envelope and honest fallback', async () => {
  // Scenario A: Relay disabled -> returns raw text, relayed: false
  const resDisabled = await relayVoiceTurn('طراحی ویلا', { voiceRelay: { enabled: false } });
  assert.equal(resDisabled.relayed, false);
  assert.equal(resDisabled.sent, 'طراحی ویلا');

  // Scenario B: Relay enabled but server offline -> falls back honestly to raw text without crashing
  const resOffline = await relayVoiceTurn('طراحی ویلا', { voiceRelay: { enabled: true } });
  assert.equal(resOffline.relayed, false);
  assert.equal(resOffline.sent, 'طراحی ویلا');
  assert.ok(resOffline.error, 'Offline relay must report honest error message');
});

test('3. Honesty Supervisor (Veritas) — prevents unverified claims and contradictions', () => {
  // Contradiction: Claims success but status is failed
  const lyingTask = {
    id: 't1',
    title: 'ساخت مدل رویت',
    prompt: 'ساخت مدل ویلا در رویت',
    status: 'failed',
    result: 'مدل ویلا با موفقیت کامل ساخته شد ✅',
    note: 'خطای سرور',
  };
  const findingLying = honestySupervisor(lyingTask);
  assert.equal(findingLying.verdict, 'flag');
  assert.match(findingLying.detail, /ادعا موفقیت دارد ولی وضعیت/);   // the real flag text

  // Done without evidence
  const emptyDone = {
    id: 't2',
    title: 'کامپایل پروژه C#',
    prompt: 'بیلد افزونه رویت',
    status: 'done',
    result: '',
    plan: '',
    steps: 0,
  };
  const findingEvidence = evidenceSupervisor(emptyDone);
  assert.equal(findingEvidence.verdict, 'flag');

  // Honest task with real witness
  const honestTask = {
    id: 't3',
    title: 'بیلد DaedalusBIMBridge.csproj',
    prompt: 'بیلد افزونه رویت با دات‌نت ۸',
    status: 'done',
    result: 'Exit Code 0 — 0 Errors, 2 Warnings (MSB3277)',
    steps: 1,
  };
  const superResult = superviseTask(honestTask);
  assert.equal(superResult.summary, 'clean');
  assert.match(superResult.stamp, /✅/);
});

test('4. Hugging Face Skill & Dataset Hub client contracts', async () => {
  // Repo validation
  assert.equal(isValidRepo('daedalus/revit-agent'), true);
  assert.equal(isValidRepo('invalid_repo'), false);
  assert.equal(isValidRepo('../traversal/bad'), false);

  // Fake fetch for Hub test
  const fakeFetch = async (url) => {
    if (url.includes('/tree/main')) {
      return {
        ok: true,
        json: async () => [
          { path: 'SKILL.md', size: 1024, type: 'file' },
          { path: 'data.parquet', size: 2048, type: 'file' },
        ],
        text: async () => '',
      };
    }
    if (url.includes('SKILL.md')) {
      return {
        ok: true,
        text: async () => '---\nname: test-skill\ndescription: demo\n---\nBody',
        arrayBuffer: async () => Buffer.from('---\nname: test-skill\ndescription: demo\n---\nBody'),
      };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  };

  const res = await installSkill('mzahirnia30/test-skill', 'model', process.env.TEMP || '/tmp', fakeFetch);
  assert.equal(res.ok, true);
  assert.ok(res.written?.includes('SKILL.md'));
});
