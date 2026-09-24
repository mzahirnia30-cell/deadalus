// securityContract.test.mjs — the v1.10 security posture, asserted once each.
// These read the shipped sources because the failures they encode were
// contract violations (a renderer able to probe arbitrary IPC channels, a
// window that could navigate itself anywhere, remote script in the page).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const preload = read('src/preload/index.ts');
const main = read('src/main/index.ts');
const html = read('src/renderer/index.html');

test('security: every ipcRenderer.invoke goes through the allowlist gate', () => {
  assert.ok(preload.includes('ALLOWED_INVOKE'), 'allowlist exists');
  assert.ok(preload.includes('function inv('), 'inv() gate exists');
  assert.match(preload, /if \(!ALLOWED_INVOKE\.has\(channel\)\) return Promise\.reject/, 'inv() refuses non-listed channels');
  // No raw invoke left outside the gate (the gate itself is the only caller).
  const raw = preload.split('function inv(')[1] ? preload.split('function inv(')[0] : preload;
  assert.ok(!raw.includes('ipcRenderer.invoke'), 'no ipcRenderer.invoke before the gate definition');
  // A known-good and a known-absent channel, as boundary rows.
  assert.ok(preload.includes("'settings:get'"), 'settings:get is allowed');
  assert.ok(!preload.includes("'shell:writeFile'"), 'invented channels are not allowed');
});

test('security: subscriptions are scoped too', () => {
  assert.ok(preload.includes('ALLOWED_SUBSCRIBE'), 'subscribe allowlist exists');
  for (const ch of ["'ai:chat-delta'", "'tts:audio'", "'window:state'", "'update:progress'"]) {
    assert.ok(preload.includes(ch), 'subscribe list carries ' + ch);
  }
});

test('security: the renderer cannot navigate the window to arbitrary URLs', () => {
  assert.match(main, /will-navigate/, 'navigation guard exists');
  assert.match(main, /e\.preventDefault\(\)/, 'disallowed navigations are prevented');
  assert.match(main, /file:\/\//, 'file:// loads are allowed');
});

test('security: the renderer page ships a CSP with no remote script', () => {
  assert.ok(html.includes('Content-Security-Policy'), 'CSP meta is present');
  assert.ok(html.includes("script-src 'self'"), 'scripts are self-only');
  assert.ok(html.includes("frame-src 'none'"), 'no iframes');
  assert.ok(html.includes("object-src 'none'"), 'no plugin objects');
});

test('security: contextIsolation stays on and node integration stays off', () => {
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /nodeIntegration: false/);
});

test('security: the preload gate forwards to ipcRenderer.invoke (no self-recursion)', () => {
  // Regression: inv() once called itself, and every IPC crashed the renderer
  // with "Maximum call stack size exceeded" on the very first settings load.
  assert.match(preload, /return ipcRenderer\.invoke\(channel, \.\.\.args\);/, 'inv() forwards to ipcRenderer.invoke');
  assert.ok(!/return inv\(channel, \.\.\.args\);/.test(preload), 'inv() must never call itself');
});
