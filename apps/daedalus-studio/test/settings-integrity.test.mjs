// settings-integrity.test.mjs — the contract for "the app must never delete my data".
//
// Two real regressions are locked here:
//   1. A stale (un-hydrated) renderer store wrote a default-shaped settings.json and
//      silently deleted aiProviders / agentPermissions / chatConversations.
//   2. Settings hydrated per-route, so the title bar's theme/density/font controls
//      read and wrote defaults on routes that never loaded them — they looked dead.
//
// The merge rule is exercised for real (compiled from source); the wiring is checked
// against the actual sources so a future refactor cannot quietly reopen the hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '..');
const out = path.join(here, '.tmp-settings-merge');
fs.rmSync(out, { recursive: true, force: true });
const require = createRequire(import.meta.url);
// The repo's own TypeScript, invoked directly (no shell, so it works on Windows).
const tsc = require.resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, 'src/main/settingsMerge.ts', '--outDir', out, '--module', 'commonjs', '--target', 'es2020'], { cwd: app, stdio: 'pipe' });
const { mergeSettings } = require(path.join(out, 'settingsMerge.js'));
fs.rmSync(out, { recursive: true, force: true });

const P = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, models: [] }));
const disk = {
  aiProviders: P(2),
  agentPermissions: { sysExec: true },
  chatConversations: [{ id: 'c1' }],
  appearance: { theme: 'dark', fontSize: 16 },
};

const cases = [
  ['an incoming object that omits keys keeps them', { appearance: { theme: 'light' } }, 2, true],
  ['a stale empty provider list is refused', { aiProviders: [], appearance: {} }, 2, true],
  ['a deliberate wipe is honoured', { aiProviders: [], providerWipe: true }, 0, true],
  ['a real provider list replaces the old one', { aiProviders: P(3) }, 3, true],
  ['deleting one provider works', { aiProviders: P(1) }, 1, true],
  ['providerWipe never lands in the file', { aiProviders: [], providerWipe: true }, 0, false],
];

test('mergeSettings: stale writes cannot delete user data', async (t) => {
  for (const [name, incoming, expectProviders, expectPermissions] of cases) {
    await t.test(name, () => {
      const { merged } = mergeSettings(disk, incoming);
      assert.equal(merged.aiProviders.length, expectProviders);
      if (expectPermissions) assert.deepEqual(merged.agentPermissions, disk.agentPermissions);
      assert.equal('providerWipe' in merged, false);
    });
  }

  await t.test('a refused wipe reports itself', () => {
    assert.equal(mergeSettings(disk, { aiProviders: [] }).blockedWipe, true);
    assert.equal(mergeSettings(disk, { aiProviders: P(1) }).blockedWipe, false);
    assert.equal(mergeSettings({ aiProviders: [] }, { aiProviders: [] }).blockedWipe, false);
  });
});

const read = (p) => fs.readFileSync(path.join(app, p), 'utf-8');

test('the wiring that made this reachable is fixed', async (t) => {
  const store = read('src/renderer/stores/settingsStore.ts');
  const provider = read('src/renderer/theme/ThemeProvider.tsx');
  const main = read('src/main/index.ts');  await t.test('every settings mutation merges over a fresh disk read', () => {
    assert.match(store, /async function mergeOverDisk/);
    for (const fn of ['saveSettings', 'updateAppearance', 'addProvider', 'removeProvider', 'updateProvider']) {
      const at = store.indexOf(`${fn}: async`);
      assert.ok(at > 0, `${fn} exists`);
      assert.match(store.slice(at, at + 400), /mergeOverDisk\(/, `${fn} must merge over disk`);
    }
    // The broken shape: building a write from the in-memory store alone.
    assert.doesNotMatch(store, /currentSettings\.aiProviders/);
  });

  await t.test('settings hydrate app-wide, not per route', () => {
    assert.match(provider, /const loadSettings = useSettingsStore\(\(s\) => s\.loadSettings\)/);
    assert.match(provider, /void loadSettings\(\)/);
  });

  await t.test('main refuses a stale empty provider list', () => {
    assert.match(main, /mergeSettings\(loadSettings\(\), settings/);
    assert.match(main, /blockedWipe/);
  });
});
