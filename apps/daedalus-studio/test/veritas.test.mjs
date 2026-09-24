// veritas.test.mjs — the honesty engine's executable contract (v1.9).
// Tables drive it: each row is (message, trace, expected verdict). The engine
// must stamp exactly per the table — no interpretation, no soft passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// veritas.ts is TS; compile-check it the same way the other cognition tests do —
// via the TS source transpiled with the repo's existing esbuild-style loader
// (typescript package is already a devDependency for the other tests).
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '../src/renderer/services/cognition/veritas.ts'), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', 'require', js)(mod, mod.exports, createRequire(import.meta.url));
const { auditTurn, veritasPromptBlock } = mod.exports;

const CASES = [
  {
    name: 'tool claim verified when the trace contains the call',
    msg: 'ابزار design_preview را اجرا کردم و نتیجه گرفت.',
    trace: [{ tool: 'design_preview', ok: true }],
    verdict: 'verified',
  },
  {
    name: 'tool claim contradicted when the trace lacks it',
    msg: 'ابزار revit_execute را اجرا کردم.',
    trace: [{ tool: 'design_preview', ok: true }],
    verdict: 'contradicted',
  },
  {
    name: 'image claim unverified with no image tool',
    msg: 'تصویر را تولید کردم.',
    trace: [],
    verdict: 'unverified',
  },
  {
    name: 'image claim contradicted when image tool failed',
    msg: 'رندر را ساختم.',
    trace: [{ tool: 'image_generate', ok: false }],
    verdict: 'contradicted',
  },
  {
    name: 'image claim verified with a successful image tool',
    msg: 'تصویر تولید شد.',
    trace: [{ tool: 'image_generate', ok: true, summary: 'renders/x.png' }],
    verdict: 'verified',
  },
  {
    name: 'file claim unverified without a matching fs write',
    msg: 'فایل plan.json را ساختم.',
    trace: [{ tool: 'fs:read', ok: true }],
    verdict: 'unverified',
  },
  {
    name: 'file claim verified against the matching write summary',
    msg: 'فایل plan.json را ساختم.',
    trace: [{ tool: 'fs:write', ok: true, summary: 'wrote plan.json (2.1 KB)' }],
    verdict: 'verified',
  },
  {
    name: 'no checkable claims → verified (nothing stamped wrong)',
    msg: 'تعریف فضا در معماری، موضوعی نظری است.',
    trace: [],
    verdict: 'verified',
  },
];

test('veritas verdict table', () => {
  for (const c of CASES) {
    const r = auditTurn(c.msg, c.trace);
    assert.equal(r.summary, c.verdict, `${c.name}: got ${r.summary}, want ${c.verdict} — checks: ${JSON.stringify(r.checks)}`);
    assert.ok(r.stamp.length > 0, 'stamp always present');
  }
});

test('veritas stamp classes are distinct per verdict', () => {
  const ok = auditTurn('ابزار web_search را اجرا کردم.', [{ tool: 'web_search', ok: true }]);
  const bad = auditTurn('ابزار web_search را اجرا کردم.', []);
  assert.ok(ok.stamp.startsWith('✅'), 'verified stamp starts ✅');
  assert.ok(bad.stamp.startsWith('❌'), 'contradicted stamp starts ❌');
});

test('veritas prompt block contains the contract rules', () => {
  const block = veritasPromptBlock();
  assert.match(block, /VERITAS/);
  assert.match(block, /Never report a tool result/);
  assert.match(block, /بدون شاهد/);
});
