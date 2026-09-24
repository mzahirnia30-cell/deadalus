// Tests for the chat tool-protocol parser and the memories sanitizer.
// Pure logic only — no Electron, no MCP, no network (same pattern as
// providerModels.test.mjs / provider-audit.test.cjs: compile TS on the fly).
// Run: node --test test/toolProtocol.test.mjs
'use strict';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src', 'renderer', 'services', 'memories.ts');
const LOOP = path.join(ROOT, 'src', 'renderer', 'services', 'toolProtocol.ts');
const GLOBAL_TYPES = path.join(ROOT, 'src', 'renderer', 'types', 'electron.d.ts');
const OUT = path.join(ROOT, 'test', '.tmp-toolprotocol');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync(
  'npx tsc ' + JSON.stringify(SRC) + ' ' + JSON.stringify(LOOP) + ' ' + JSON.stringify(GLOBAL_TYPES) + ' --outDir ' + JSON.stringify(OUT) +
  ' --skipLibCheck --target es2020 --module commonjs --esModuleInterop --moduleResolution node',
  { cwd: ROOT, stdio: 'pipe' }
);

const req = createRequire(import.meta.url);
const memories = req(path.join(OUT, 'memories.js'));
const loop = req(path.join(OUT, 'toolProtocol.js'));

// ---- parseAssistantTurn ------------------------------------------------------

test('turn without a tool block parses as plain text', () => {
  const t = loop.parseAssistantTurn('سلام، ویلا ۲۵۰ متری را طراحی می‌کنم.');
  assert.equal(t.call, null);
  assert.equal(t.before, 'سلام، ویلا ۲۵۰ متری را طراحی می‌کنم.');
  assert.equal(t.after, '');
});

test('turn with a well-formed tool call splits before/after and parses args', () => {
  const text = [
    'Let me run the design engine first.',
    '',
    '```tool',
    '{"name": "design_preview", "args": {"prompt": "villa 250 m2", "seed": 7}}',
    '```',
  ].join('\n');
  const t = loop.parseAssistantTurn(text);
  assert.equal(t.before, 'Let me run the design engine first.');
  assert.deepEqual(t.call, { name: 'design_preview', args: { prompt: 'villa 250 m2', seed: 7 } });
  assert.equal(t.after, '');
});

test('malformed JSON in a tool block degrades to plain text (no fake execution)', () => {
  const text = '```tool\n{"name": "design_preview", "args": {"prompt": }}\n```';
  const t = loop.parseAssistantTurn(text);
  assert.equal(t.call, null);
});

test('block without a name is not a tool call', () => {
  const t = loop.parseAssistantTurn('```tool\n{"args": {}}\n```');
  assert.equal(t.call, null);
});

test('tolerates trailing commas', () => {
  const t = loop.parseAssistantTurn('```tool\n{"name": "memory_list", "args": {},}\n```');
  assert.ok(t.call);
  assert.equal(t.call.name, 'memory_list');
});

test('text after the tool block is preserved in `after`', () => {
  const text = '```tool\n{"name": "memory_list", "args": {}}\n```\nchecking memories';
  const t = loop.parseAssistantTurn(text);
  assert.equal(t.after, 'checking memories');
});

// ---- stripToolBlocks ----------------------------------------------------------

test('stripToolBlocks removes fenced blocks and collapses blank runs', () => {
  const text = 'Answer part one.\n\n```tool\n{"name":"x","args":{}}\n```\n\n\n\nAnswer part two.';
  const out = loop.stripToolBlocks(text);
  assert.ok(!out.includes('```'));
  assert.ok(out.includes('Answer part one.'));
  assert.ok(out.includes('Answer part two.'));
  assert.ok(!out.includes('\n\n\n'));
});

// ---- memories sanitizer ---------------------------------------------------------

test('sanitizeMemories drops invalid entries, normalizes text, caps at 100', () => {
  const many = Array.from({ length: 130 }, (_, i) => ({ id: 'm' + i, text: 'mem ' + i, at: '2026-01-01', source: 'user' }));
  const out = memories.sanitizeMemories([
    { text: '  prefers   brick   facades  ', source: 'agent' },
    { noText: true },
    null,
    'string',
    ...many,
  ]);
  assert.equal(out[0].text, 'prefers brick facades');
  assert.equal(out[0].source, 'agent');
  assert.equal(out.length, 100);
});
