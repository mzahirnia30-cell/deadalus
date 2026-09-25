// skillHub.test.mjs — the Hugging Face library contract (v1.12).
//
// The Hub is a skill & dataset LIBRARY, not a silent downloader:
//   1. a repo without SKILL.md is refused BY NAME (never an empty install),
//   2. gated repos say "gated" (never "no files"),
//   3. oversize files are SKIPPED WITH SIZE + the manual command,
//   4. parquet/arrow bytes survive (binary-safe, not text-mangled).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { execSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const TMP = path.join(here, '.tmp-skillhub');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
try {
  execSync(
    'npx tsc ../../src/main/skillHub.ts --outDir . --module commonjs --target es2020 --skipLibCheck --moduleResolution node',
    { cwd: TMP, stdio: 'pipe', timeout: 90_000 }
  );
} catch (e) {
  console.error(e.stdout?.toString(), e.stderr?.toString());
  throw e;
}

const hub = require(path.join(TMP, 'skillHub.js'));

function fakeFetch(routes) {
  return async (u) => {
    for (const [match, body] of routes) {
      if (u.includes(match)) return body;
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  };
}
const treeBody = (files) => ({
  ok: true, status: 200,
  json: async () => files,
  text: async () => JSON.stringify(files),
});
const textBody = (t) => ({
  ok: true, status: 200, json: async () => ({}), text: async () => t,
});
const binBody = (bytes) => ({
  ok: true, status: 200, json: async () => ({}), text: async () => { throw new Error('must not read binary as text'); },
  arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
});

test('repo ids are strict org/name — no traversal, no URLs', () => {
  assert.equal(hub.isValidRepo('org/name'), true);
  for (const bad of ['../x', 'org', 'org/', '/name', 'https://x/y', 'org/na me', '']) {
    assert.equal(hub.isValidRepo(bad), false, bad);
  }
});

test('a repo without SKILL.md is refused by name', async () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  const fetch = fakeFetch([['/tree/main', treeBody([{ path: 'README.md', size: 10, type: 'file' }])]]);
  const r = await hub.installSkill('org/noskill', 'model', dest, fetch);
  assert.equal(r.ok, false);
  assert.match(r.error, /no SKILL\.md/);
});

test('gated repos say gated, never empty', async () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  const fetch = fakeFetch([['/tree/main', { ok: false, status: 401, json: async () => ({}), text: async () => '' }]]);
  const r = await hub.installSkill('org/gated', 'model', dest, fetch);
  assert.equal(r.ok, false);
  assert.match(r.error, /gated/i);
});

test('dataset pull is binary-safe: parquet bytes survive byte-identical', async () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  const blob = Buffer.from([0x50, 0x41, 0x52, 0x31, 0x00, 0xff, 0xd8, 0x41, 0x52, 0x52, 0x4f, 0x57]);
  const fetch = fakeFetch([
    ['/tree/main', treeBody([{ path: 'data/part.parquet', size: blob.length, type: 'file' }])],
    ['/resolve/main/', binBody(blob)],
  ]);
  const r = await hub.pullDataset('org/ds', dest, fetch);
  assert.equal(r.ok, true);
  const got = fs.readFileSync(path.join(dest, 'org', 'ds', 'data', 'part.parquet'));
  assert.ok(got.equals(blob), 'parquet bytes must survive byte-identical');
});

test('oversize dataset files are skipped with size + the manual command', async () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  const big = hub.DATA_FILE_MAX + 1024;
  const fetch = fakeFetch([['/tree/main', treeBody([{ path: 'big/data.parquet', size: big, type: 'file' }])]]);
  const r = await hub.pullDataset('org/big', dest, fetch);
  assert.equal(r.ok, false);
  assert.match(r.skipped[0].reason, /huggingface-cli download/);
});

test('Chat exposes /skills search|get|data and the Hub IPC is registered', () => {
  const slash = read('src/renderer/services/slashCommands.ts');
  assert.match(slash, /\/skills search/);
  assert.match(slash, /\/skills get/);
  assert.match(slash, /\/skills data/);
  assert.match(read('src/main/skills.ts'), /ipcMain\.handle\('skills:hub-search'/);
  assert.match(read('src/main/skills.ts'), /ipcMain\.handle\('skills:hub-install'/);
  assert.match(read('src/main/skills.ts'), /ipcMain\.handle\('skills:hub-data'/);
  // Exactly once: only skills.ts registers the hub channels; index.ts must never
  // re-register them (the duplicate threw at boot and aborted setupIPC midway).
  assert.doesNotMatch(read('src/main/index.ts'), /ipcMain\.handle\('skills:hub-'/);
  assert.match(read('src/preload/index.ts'), /skills:hub-search/);
  assert.match(read('src/renderer/types/electron.d.ts'), /hubSearch/);
});
