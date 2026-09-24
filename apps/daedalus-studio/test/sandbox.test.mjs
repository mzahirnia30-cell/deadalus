// Tests for the sandbox path guard, URL guard, HTML→text, and theme registry.
// Pure logic only — no Electron, no network (same compile-on-the-fly pattern
// as toolProtocol.test.mjs).
// Run: node --test test/sandbox.test.mjs
'use strict';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src', 'main');
const OUT = path.join(ROOT, 'test', '.tmp-sandbox');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
execSync(
  'npx tsc ' + JSON.stringify(path.join(SRC, 'sandbox.ts')) + ' ' + JSON.stringify(path.join(SRC, 'webText.ts')) + ' ' + JSON.stringify(path.join(ROOT, 'src', 'renderer', 'services', 'themes.ts')) +
  ' --outDir ' + JSON.stringify(OUT) +
  ' --skipLibCheck --target es2020 --module commonjs --esModuleInterop --moduleResolution node --lib es2020,dom',
  { cwd: ROOT, stdio: 'pipe' }
);

const req = createRequire(import.meta.url);
const sandbox = req(path.join(OUT, 'main', 'sandbox.js'));
const webText = req(path.join(OUT, 'main', 'webText.js'));
const themes = req(path.join(OUT, 'renderer', 'services', 'themes.js'));

// ---- path sandbox ---------------------------------------------------------------

test('granted folder allows files inside it', () => {
  const r = sandbox.checkPathSandbox('C:\\proj\\src\\a.ts', ['C:\\proj'], { foldersPermission: true });
  assert.deepEqual(r, { ok: true });
});

test('path outside granted folders is refused', () => {
  const r = sandbox.checkPathSandbox('C:\\Windows\\system32\\config', ['C:\\proj'], { foldersPermission: true });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'outside-granted');
});

test('sibling prefix directory does not pass (no C:\\proj2 leak)', () => {
  const r = sandbox.checkPathSandbox('C:\\proj2\\x', ['C:\\proj'], { foldersPermission: true });
  assert.equal(r.ok, false);
});

test('folders switch OFF refuses with permission-off before anything else', () => {
  const r = sandbox.checkPathSandbox('C:\\proj\\a.ts', ['C:\\proj'], { foldersPermission: false });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'permission-off');
});

test('computer switch allows everything (the switch IS consent)', () => {
  const r = sandbox.checkPathSandbox('C:\\anywhere\\x', [], { allowAll: true });
  assert.deepEqual(r, { ok: true });
});

test('no granted folders → no-folders-granted', () => {
  const r = sandbox.checkPathSandbox('C:\\x\\y', [], { foldersPermission: true });
  assert.equal(r.reason, 'no-folders-granted');
});

test('explicitly attached files are allowed', () => {
  const r = sandbox.checkPathSandbox('C:\\data\\brief.pdf', [], { foldersPermission: true, extraPaths: ['C:\\data\\brief.pdf'] });
  assert.deepEqual(r, { ok: true });
});

test('isWithinAny normalizes separators and trailing slashes', () => {
  assert.equal(sandbox.isWithinAny('C:/proj/', 'C:\\proj\\sub\\file.md'), true);
  assert.equal(sandbox.isWithinAny('C:/proj', 'C:/project/x'), false);
});

// ---- URL guard (SSRF) ------------------------------------------------------------

test('public https URL passes', () => {
  const r = webText.urlGuard('https://www.archdaily.com/307256/dnb-bank-headquarters-mvrdv');
  assert.equal(r.ok, true);
});

test('localhost and private IP ranges are blocked by default', () => {
  assert.equal(webText.urlGuard('http://localhost:5173').ok, false);
  assert.equal(webText.urlGuard('http://127.0.0.1:8083').ok, false);
  assert.equal(webText.urlGuard('http://192.168.1.10/x').ok, false);
  assert.equal(webText.urlGuard('http://10.0.0.5/x').ok, false);
  assert.equal(webText.urlGuard('http://172.16.0.1/x').ok, false);
  assert.equal(webText.urlGuard('http://169.254.1.1/x').ok, false);
});

test('allowPrivate lifts the block only explicitly', () => {
  const r = webText.urlGuard('http://127.0.0.1:8083', true);
  assert.equal(r.ok, true);
});

test('non-http protocols are refused', () => {
  assert.equal(webText.urlGuard('file:///C:/Windows').ok, false);
  assert.equal(webText.urlGuard('ftp://example.com').ok, false);
});

// ---- HTML→text + ArchDaily extraction ---------------------------------------------

test('htmlToText strips scripts, tags, and collapses whitespace', () => {
  const html = '<html><head><script>evil()</script><style>.x{}</style></head><body><h1>Title</h1><p>Hello   world</p><p>Second</p></body></html>';
  const text = webText.htmlToText(html);
  assert.ok(!text.includes('evil'));
  assert.ok(text.includes('Title'));
  assert.ok(text.includes('Hello world'));
  assert.ok(!text.includes('<'));
});

test('extractTitle reads the title and decodes entities', () => {
  assert.equal(webText.extractTitle('<title>A &amp; B House</title>'), 'A & B House');
});

test('extractArchDaily pulls meta fields without inventing them', () => {
  const html = '<html><head><title>DNB Headquarters | ArchDaily</title>' +
    '<meta property="og:title" content="DNB Headquarters | ArchDaily"/>' +
    '<meta name="architects" content="MVRDV"/>' +
    '<meta name="location" content="Oslo, Norway"/></head><body><p>Text.</p></body></html>';
  const d = webText.extractArchDaily(html);
  assert.equal(d.title, 'DNB Headquarters');
  assert.equal(d.architects, 'MVRDV');
  assert.equal(d.location, 'Oslo, Norway');
  assert.equal(d.year, '');
});

test('parseDuckDuckGo extracts results and unwraps uddg redirects', () => {
  const html = '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa">Example A</a>' +
    '<a class="result__snippet" href="#">First snippet</a>' +
    '<a class="result__a" href="https://example.com/b">Example B</a>' +
    '<a class="result__snippet" href="#">Second snippet</a>';
  const out = webText.parseDuckDuckGo(html);
  assert.equal(out.length, 2);
  assert.equal(out[0].url, 'https://example.com/a');
  assert.equal(out[0].title, 'Example A');
  assert.equal(out[1].snippet, 'Second snippet');
});

// ---- theme registry -----------------------------------------------------------------

test('theme registry has 10 packs with unique ids and full ramps', () => {
  assert.equal(themes.THEME_PACKS.length, 10);
  const ids = new Set(themes.THEME_PACKS.map((t) => t.id));
  assert.equal(ids.size, 10);
  for (const t of themes.THEME_PACKS) {
    for (const step of ['50', '500', '900']) assert.ok(t.ramp[step], t.id + ' missing ' + step);
    assert.equal(t.swatch.length, 3);
    assert.equal(t.glow.length, 3);
  }
});

test('getTheme falls back to the first pack for unknown ids', () => {
  assert.equal(themes.getTheme('nope').id, 'mono');
  assert.equal(themes.getTheme(undefined).id, 'mono');
});
