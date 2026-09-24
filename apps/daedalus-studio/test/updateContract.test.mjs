// updateContract.test.mjs — executable contract for the in-place update system.
// The behaviors below are the spec: engine, stage script, IPC wiring and the
// two orphaned bug fixes must satisfy exactly these — nothing more, nothing less.
// All filesystem tests run on throwaway tmp fixtures; the real install is never
// touched (the only test that reads real files reads our own sources/package.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(here, '..');
const enginePath = path.join(appRoot, 'scripts', 'update-apply.mjs');
const stagePath = path.join(appRoot, 'scripts', 'release-stage.mjs');
const srcOf = (rel) => fs.readFileSync(path.join(appRoot, rel), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8'));

const E = await import(pathToFileURL(enginePath).href);
const S = await import(pathToFileURL(stagePath).href);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-upd-'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---------- fixtures ---------------------------------------------------------
function mkInstall(dir, version) {
  fs.mkdirSync(path.join(dir, 'resources', 'build-info'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'resources', 'python'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'resources', 'app.asar'), `OLD-${version}`);
  fs.writeFileSync(path.join(dir, 'resources', 'build-info', 'version.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(dir, 'resources', 'python', 'stt_service.py'), 'OLD-PY');
  fs.writeFileSync(path.join(dir, 'Uninstall DAEDALUS Studio.exe'), 'NSIS-KEEP-ME');
  fs.writeFileSync(path.join(dir, 'app.dll'), 'OLD-DLL');
  fs.writeFileSync(path.join(dir, 'DAEDALUS Studio.exe'), 'OLD-EXE');
  return dir;
}
function mkSource(dir, version) {
  fs.mkdirSync(path.join(dir, 'resources', 'build-info'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'resources', 'python'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'resources', 'app.asar'), `NEW-${version}`);
  fs.writeFileSync(path.join(dir, 'resources', 'build-info', 'version.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(dir, 'resources', 'python', 'stt_service.py'), 'NEW-PY');
  fs.writeFileSync(path.join(dir, 'app.dll'), 'NEW-DLL');
  fs.writeFileSync(path.join(dir, 'DAEDALUS Studio.exe'), 'NEW-EXE');
  return dir;
}
const read = (p) => fs.readFileSync(p, 'utf8');
const exists = (p) => fs.existsSync(p);
const cli = (...args) => spawnSync(process.execPath, [enginePath, ...args], { encoding: 'utf8', timeout: 30000 });
const lastJson = (out) => {
  const lines = out.trim().split('\n').filter(Boolean);
  return JSON.parse(lines[lines.length - 1]);
};

const REG_DUMP = [
  'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\d34416f2-old',
  '    DisplayName    REG_SZ    DAEDALUS Studio',
  '    DisplayVersion    REG_SZ    1.8.0',
  '    UninstallString    REG_SZ    "C:\\Users\\me\\AppData\\Local\\Programs\\DAEDALUS\\Uninstall DAEDALUS Studio.exe" /currentuser',
  '',
  'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\f82320dc-cur',
  '    DisplayName    REG_SZ    DAEDALUS Studio 1.9.3',
  '    DisplayVersion    REG_SZ    1.9.3',
  '    UninstallString    REG_SZ    "C:\\Users\\me\\AppData\\Local\\Programs\\DAEDALUS Studio\\Uninstall DAEDALUS Studio.exe" /currentuser',
].join('\n');
const CURRENT_INSTALL = 'C:\\Users\\me\\AppData\\Local\\Programs\\DAEDALUS Studio';

// ---------- 1. version arithmetic + gate ------------------------------------
test('compareVersions — table', () => {
  const rows = [
    ['1.9.4', '1.9.3', 1], ['1.9.3', '1.9.3', 0], ['1.9.3', '1.9.4', -1],
    ['2.0.0', '10.0.0', -1], ['1.10.0', '1.9.9', 1], ['v1.9.4', '1.9.4', 0],
    ['1.9.4.1', '1.9.4', 1], ['0.0.0', '1.9.3', -1],
  ];
  for (const [a, b, want] of rows) assert.equal(E.compareVersions(a, b), want, `${a} vs ${b}`);
});

test('gate — newer ok, equal needs force, older rejected', () => {
  assert.equal(E.gate({ sourceVersion: '1.9.4', installedVersion: '1.9.3' }).ok, true);
  assert.equal(E.gate({ sourceVersion: '1.9.4', installedVersion: '1.9.3', force: false }).ok, true);
  const eq = E.gate({ sourceVersion: '1.9.4', installedVersion: '1.9.4' });
  assert.equal(eq.ok, false);
  assert.match(eq.reason, /force/i);
  assert.equal(E.gate({ sourceVersion: '1.9.4', installedVersion: '1.9.4', force: true }).ok, true);
  const down = E.gate({ sourceVersion: '1.9.2', installedVersion: '1.9.3' });
  assert.equal(down.ok, false);
  assert.match(down.reason, /older/i);
});

// ---------- 2. installed-version resolution chain ---------------------------
test('installed version: build-info wins, then .last-update, then registry, then unknown', async () => {
  const dir = path.join(tmp, 'chain'); mkInstall(dir, '1.9.3');
  assert.deepEqual(E.resolveInstalledVersion({ installDir: dir, regDump: REG_DUMP }), { version: '1.9.3', via: 'build-info' });

  fs.rmSync(path.join(dir, 'resources', 'build-info'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.last-update.json'), JSON.stringify({ from: '1.9.3', to: '2.0.0', ok: true }));
  assert.deepEqual(E.resolveInstalledVersion({ installDir: dir, regDump: REG_DUMP }), { version: '2.0.0', via: 'last-update' });

  fs.rmSync(path.join(dir, '.last-update.json'));
  // the registry entry must point at THIS install (lookup is by uninstall path)
  const dumpForDir = REG_DUMP.replace(CURRENT_INSTALL, dir);
  assert.deepEqual(E.resolveInstalledVersion({ installDir: dir, regDump: dumpForDir }), { version: '1.9.3', via: 'registry' });
  assert.deepEqual(E.resolveInstalledVersion({ installDir: dir, regDump: '' }), { version: null, via: 'unknown' });
});

test('writeBuildInfo roundtrip', async () => {
  const dir = path.join(tmp, 'bi'); fs.mkdirSync(dir, { recursive: true });
  const out = await E.writeBuildInfo(dir, '9.9.9');
  assert.equal(JSON.parse(read(out.path)).version, '9.9.9');
  assert.equal(E.readVersionFile(out.path), '9.9.9');
  assert.equal(E.readVersionFile(path.join(dir, 'nope.json')), null);
});

// ---------- 3. registry parsing / selection / update ------------------------
test('registry: dump parses, current entry wins, zombies listed, reg adds shaped', () => {
  const entries = E.parseUninstallDump(REG_DUMP);
  assert.equal(entries.length, 2);
  const cur = E.pickUninstallEntry(entries, CURRENT_INSTALL);
  assert.equal(cur.key.includes('f82320dc-cur'), true);
  assert.equal(cur.displayVersion, '1.9.3');
  const zombies = E.listZombies(entries, CURRENT_INSTALL);
  assert.equal(zombies.length, 1);
  assert.equal(zombies[0].key.includes('d34416f2-old'), true);
  assert.equal(E.pickUninstallEntry(entries, 'D:\\nowhere'), null);

  const cmds = E.regAddVersionCommands(cur.key, '1.9.4');
  assert.equal(cmds.length, 2);
  assert.ok(cmds[0].includes('DisplayVersion') && cmds[0].includes('1.9.4') && cmds[0].includes('/f'));
  assert.ok(cmds[1].includes('DisplayName') && cmds[1].join(' ').includes('1.9.4'));
});

// ---------- 4. dist-release discovery ---------------------------------------
test('dist candidates: override first, dead paths skipped, highest latest wins', () => {
  const dead = path.join(tmp, 'no-such-dist');
  const good = path.join(tmp, 'good-dist');
  fs.mkdirSync(good, { recursive: true });
  fs.writeFileSync(path.join(good, 'latest.json'), JSON.stringify({ version: '1.9.4' }));
  const cands = E.distCandidates({ home: tmp, override: dead });
  assert.equal(cands[0], dead); // override is honored, then defaults
  assert.ok(cands.length >= 2);
  assert.equal(E.pickDistRelease([dead, good], exists), good); // dead path skipped → first ledger wins
  assert.equal(E.pickDistRelease([dead], exists), null);
});

// ---------- 5. the swap itself (tmp install, real files) --------------------
test('executeStaged: swap, backup, uninstaller survives, ledger written', async () => {
  const inst = mkInstall(path.join(tmp, 'swap-inst'), '1.9.3');
  const src = mkSource(path.join(tmp, 'swap-src'), '1.9.4');
  const st = await E.stage({ sourceDir: src, installDir: inst });
  assert.ok(st.bytes > 0 && st.files >= 5);
  assert.ok(exists(path.join(inst, '.update-staged', 'resources', 'app.asar')));

  const res = await E.executeStaged({ installDir: inst, prevVer: '1.9.3', newVer: '1.9.4', waitPid: null });
  assert.equal(res.ok, true);
  assert.ok('relaunch' in res, 'a successful swap must report whether it relaunched the app');
  assert.match(fs.readFileSync(enginePath, 'utf8'), /relaunchInstalledApp/);
  // asar-fs defense: the RUN_AS_NODE child must not treat app.asar as an archive
  assert.match(fs.readFileSync(enginePath, 'utf8'), /noAsar/);
  assert.match(srcOf('src/main/update.ts'), /ELECTRON_NO_ASAR/);
  assert.equal(read(path.join(inst, 'resources', 'app.asar')), 'NEW-1.9.4');
  assert.equal(read(path.join(inst, 'resources', 'python', 'stt_service.py')), 'NEW-PY');
  assert.equal(read(path.join(inst, 'app.dll')), 'NEW-DLL');
  // rollback right + protected files
  assert.equal(read(path.join(inst, 'resources.bak-1.9.3', 'app.asar')), 'OLD-1.9.3');
  assert.equal(read(path.join(inst, 'Uninstall DAEDALUS Studio.exe')), 'NSIS-KEEP-ME');
  assert.equal(exists(path.join(inst, '.update-staged')), false);
  const lu = JSON.parse(read(path.join(inst, '.last-update.json')));
  assert.deepEqual([lu.from, lu.to, lu.ok], ['1.9.3', '1.9.4', true]);
  // resolution now reports the new version through build-info
  assert.equal(E.resolveInstalledVersion({ installDir: inst }).version, '1.9.4');
});

test('executeStaged: injected failure after backup → full restore + honest ledger', async () => {
  const inst = mkInstall(path.join(tmp, 'fail-inst'), '1.9.3');
  const src = mkSource(path.join(tmp, 'fail-src'), '1.9.4');
  await E.stage({ sourceDir: src, installDir: inst });
  await assert.rejects(
    () => E.executeStaged({ installDir: inst, prevVer: '1.9.3', newVer: '1.9.4', waitPid: null, injectFailAfterBackup: true }),
    /injected/
  );
  assert.equal(read(path.join(inst, 'resources', 'app.asar')), 'OLD-1.9.3'); // restored
  assert.equal(exists(path.join(inst, 'resources.bak-1.9.3')), false);        // no dangling backup
  const lu = JSON.parse(read(path.join(inst, '.last-update.json')));
  assert.deepEqual([lu.ok, lu.to], [false, '1.9.4']);
  assert.match(lu.error, /injected/);
});

test('stage refuses to run when staged dir is missing resources (precheck)', async () => {
  const inst = mkInstall(path.join(tmp, 'pre-inst'), '1.9.3');
  fs.mkdirSync(path.join(inst, '.update-staged'), { recursive: true }); // empty staging
  await assert.rejects(
    () => E.executeStaged({ installDir: inst, prevVer: '1.9.3', newVer: '1.9.4', waitPid: null }),
    /staged/
  );
  assert.equal(read(path.join(inst, 'resources', 'app.asar')), 'OLD-1.9.3'); // untouched
  assert.equal(exists(path.join(inst, 'resources.bak-1.9.3')), false);
});

test('rollback restores the previous resources', async () => {
  const inst = path.join(tmp, 'swap-inst'); // the successful fixture above
  const res = await E.rollback({ installDir: inst });
  assert.equal(res.ok, true);
  assert.equal(read(path.join(inst, 'resources', 'app.asar')), 'OLD-1.9.3');
  assert.equal(exists(path.join(inst, 'resources.bak-1.9.3')), false);
  const lu = JSON.parse(read(path.join(inst, '.last-update.json')));
  assert.equal(lu.rollback, true);
  assert.equal(lu.to, '1.9.3');
});

// ---------- 6. CLI surface (what the app actually spawns) --------------------
test('CLI --stage gates and stages; downgrade rejected with exit 1 + JSON', () => {
  const inst = mkInstall(path.join(tmp, 'cli-inst'), '1.9.3');
  const old = mkSource(path.join(tmp, 'cli-old'), '1.9.2');
  const bad = cli('--stage', '--source', old, '--install', inst);
  assert.equal(bad.status, 1);
  assert.equal(lastJson(bad.stdout).ok, false);
  assert.match(lastJson(bad.stdout).reason, /older/i);

  const good = mkSource(path.join(tmp, 'cli-new'), '1.9.4');
  const ok = cli('--stage', '--source', good, '--install', inst);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(lastJson(ok.stdout).ok, true);
  assert.equal(exists(path.join(inst, '.update-staged', 'resources', 'app.asar')), true);
  // progress was streamed as NDJSON before the final JSON
  const rows = ok.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(rows.some((r) => r.type === 'progress' && r.stage === 'staging'));
});

test('CLI --check reports installed vs latest + updateAvailable', () => {
  const distRel = path.join(tmp, 'dist-release'); fs.mkdirSync(path.join(distRel, '1.9.4'), { recursive: true });
  fs.writeFileSync(path.join(distRel, 'latest.json'), JSON.stringify({ version: '1.9.4', notes: 'x' }));
  const inst = mkInstall(path.join(tmp, 'chk-inst'), '1.9.3');
  fs.rmSync(path.join(inst, 'resources', 'build-info'), { recursive: true }); // 1.9.3 build has none → registry
  const regFile = path.join(tmp, 'reg.txt');
  fs.writeFileSync(regFile, REG_DUMP.replace(CURRENT_INSTALL, inst));
  const r = cli('--check', '--install', inst, '--dist-release', distRel, '--reg-dump-file', regFile);
  assert.equal(r.status, 0, r.stderr);
  const j = lastJson(r.stdout);
  assert.deepEqual(
    [j.installed, j.latest, j.updateAvailable, j.distReleaseDir],
    ['1.9.3', '1.9.4', true, distRel]
  );
  assert.ok(Array.isArray(j.history) && j.history.includes('1.9.4'));
});

// ---------- 7. worker args + app wiring -------------------------------------
test('workerArgs: both modes wait for the pid; execute carries versions', () => {
  const a = E.workerArgs({ mode: 'execute', installDir: CURRENT_INSTALL, waitPid: 4242, prevVer: '1.9.3', newVer: '1.9.4' });
  assert.ok(a.includes('--execute-staged') && a.includes('--wait-pid') && a.includes('4242'));
  assert.ok(a.includes('--prev-ver') && a.includes('1.9.4') && a.includes(CURRENT_INSTALL));
  const b = E.workerArgs({ mode: 'rollback', installDir: CURRENT_INSTALL, waitPid: 7 });
  assert.ok(b.includes('--rollback') && b.includes('--wait-pid') && !b.includes('--execute-staged'));
});

test('app wiring: engine runs as node, progress forwarded, quit after spawn', () => {
  const main = srcOf('src/main/update.ts');
  assert.match(main, /ELECTRON_RUN_AS_NODE/);
  assert.match(main, /update:progress/);
  assert.match(main, /app\.quit\(\)/);
  assert.match(main, /'update:check'/);
  assert.match(main, /'update:apply'/);
  assert.match(main, /'update:rollback'/);
  assert.match(srcOf('src/main/index.ts'), /registerUpdateHandlers/);
  for (const [file, tokens] of [
    ['src/preload/index.ts', [/updateCheck:/, /updateApply:/, /updateRollback:/, /onUpdateProgress/]],
    ['src/renderer/types/electron.d.ts', [/updateCheck/, /onUpdateProgress/]],
    ['src/renderer/routes/Settings.tsx', [/\{ id: 'updates', label: 'Updates', icon: '🔄' \}/, /activeSection === 'updates'/, /UpdatesSettings/, /updateApply\??\.\(/]],
  ]) {
    const text = srcOf(file);
    for (const tok of tokens) assert.match(text, tok, `${file} must satisfy ${tok}`);
  }
});

// ---------- 8. release ledger (stage script) --------------------------------
test('stageRelease: artifacts, notes, checksums, latest.json ledger', async () => {
  const app = path.join(tmp, 'rel-app');
  const rel = path.join(app, 'release');
  fs.mkdirSync(path.join(rel, 'win-unpacked', 'resources'), { recursive: true });
  fs.writeFileSync(path.join(rel, 'win-unpacked', 'resources', 'app.asar'), 'UNPACKED');
  fs.writeFileSync(path.join(rel, 'DAEDALUS Studio Setup 1.9.4.exe'), 'SETUP-BYTES');
  fs.writeFileSync(path.join(rel, 'DAEDALUS Studio Setup 1.9.4.exe.blockmap'), 'BMAP');
  fs.writeFileSync(path.join(rel, 'DAEDALUS Studio 1.9.4.exe'), 'PORTABLE-BYTES');

  const out = await S.stageRelease({ appDir: app, version: '1.9.4', notes: '- fixes the updater' });
  const vdir = path.join(app, 'dist-release', '1.9.4');
  assert.ok(exists(path.join(vdir, 'win-unpacked', 'resources', 'app.asar')));
  assert.ok(exists(path.join(vdir, 'DAEDALUS Studio Setup 1.9.4.exe')));
  assert.match(read(path.join(vdir, 'RELEASE-NOTES.md')), /fixes the updater/);
  const sums = read(path.join(vdir, 'SHA256SUMS.txt'));
  assert.ok(sums.includes(sha('SETUP-BYTES')) && sums.includes('DAEDALUS Studio Setup 1.9.4.exe'));

  const latest = JSON.parse(read(path.join(app, 'dist-release', 'latest.json')));
  for (const k of ['version', 'builtAt', 'source', 'installer', 'sha256', 'notes']) assert.ok(k in latest, k);
  assert.equal(latest.version, '1.9.4');
  assert.equal(latest.source, path.join('1.9.4', 'win-unpacked'));
  assert.equal(latest.sha256['DAEDALUS Studio Setup 1.9.4.exe'], sha('SETUP-BYTES'));
  assert.equal(out.version, '1.9.4');

  // an older rebuild must NOT drag the ledger backwards
  fs.mkdirSync(path.join(app, 'release', 'win-unpacked'), { recursive: true });
  fs.writeFileSync(path.join(app, 'release', 'DAEDALUS Studio Setup 1.7.6.exe'), 'OLD');
  const keep = await S.stageRelease({ appDir: app, version: '1.7.6' });
  assert.equal(keep.latestKept, '1.9.4');
  assert.equal(JSON.parse(read(path.join(app, 'dist-release', 'latest.json'))).version, '1.9.4');
});

// ---------- 9. orphaned fixes (contract) ------------------------------------
test('stt_service.py owns UTF-8 on both pipes before any write', () => {
  const py = srcOf('python/stt_service.py');
  assert.match(py, /sys\.stdin\.reconfigure\(encoding="utf-8"/);
  assert.match(py, /sys\.stdout\.reconfigure\(encoding="utf-8"/);
  assert.ok(py.indexOf('reconfigure') < py.indexOf('sys.stdout.write'),
    'reconfigure must come before the first write');
});

test('ai.ts attempt-clock: 180s no-progress ceiling on streams', () => {
  const ai = srcOf('src/main/ai.ts');
  assert.match(ai, /RESCUE_ATTEMPT_MS\s*=\s*180_000/);
  assert.match(ai, /RESCUE_TICK_MS/);
  assert.match(ai, /stream stalled/);
  const stream = ai.slice(ai.indexOf("ipcMain.handle('ai:chat-stream'"), ai.indexOf("ipcMain.handle('ai:chat-abort'"));
  assert.match(stream, /setInterval/);   // watchdog starts
  assert.match(stream, /clearInterval/); // and always dies with the run
  assert.match(stream, /lastProgressAt/);
});

// ---------- 10. the one-click killers (EBUSY self-lock + dead app on failure,
//                both proven live twice on 2026-09-23) ------------------------
test('worker launcher: system node first, staged-exe fallback, never process.execPath', () => {
  const main = srcOf('src/main/update.ts');
  assert.match(main, /pickLauncher/);
  assert.match(main, /spawnSync\('node'/);              // node probe = preferred launcher
  assert.match(main, /\.update-staged'/);               // staged-exe fallback for the worker
  const worker = main.slice(main.indexOf('function spawnWorker'), main.indexOf('export function registerUpdateHandlers'));
  assert.match(worker, /stagedExe/);
  assert.match(worker, /spawn\(cmd,/);                  // generic command, chosen by pickLauncher
  assert.doesNotMatch(worker, /spawn\(process\.execPath/); // self-locking spawn is gone
});

test('engine: settle after pid death, lock-only retry, same-version skip, deferred cleanup, failure relaunch', async () => {
  const eng = srcOf('scripts/update-apply.mjs');
  assert.match(eng, /Windows releases image\/file handles/); // 800ms settle inside waitPidDeath
  assert.match(eng, /copyFileRetry/);
  assert.match(eng, /code !== 'EBUSY'/);                // only lock errors are retried
  assert.match(eng, /sameVer\) continue/);              // forced repair skips root copies
  assert.match(eng, /staged cleanup deferred/);         // cleanup never rolls back a good swap
  const cliCatch = eng.slice(eng.lastIndexOf('} catch (err) {'));
  assert.match(cliCatch, /execute-staged/);             // relaunch wired for both worker modes
  assert.match(cliCatch, /relaunchInstalledApp\(flag\(argv, '--install'\)/);
  // behavior: non-lock errors throw immediately (no five-fold retry on ENOENT)
  await assert.rejects(() => E.copyFileRetry(path.join(tmp, 'no-such-src'), path.join(tmp, 'x')), /ENOENT/);
  // behavior: fixtures/empty flags never spawn anything
  assert.equal(E.relaunchInstalledApp(''), false);
  assert.equal(E.relaunchInstalledApp(path.join(tmp, 'no-exe-dir')), false);
});

test('forced same-version repair swaps resources, leaves root payloads untouched', async () => {
  const inst = mkInstall(path.join(tmp, 'same-inst'), '1.9.4');
  const src = mkSource(path.join(tmp, 'same-src'), '1.9.4');
  await E.stage({ sourceDir: src, installDir: inst });
  const res = await E.executeStaged({ installDir: inst, prevVer: '1.9.4', newVer: '1.9.4', waitPid: null });
  assert.equal(res.ok, true);
  assert.equal(read(path.join(inst, 'resources', 'app.asar')), 'NEW-1.9.4'); // the real payload swapped
  assert.equal(read(path.join(inst, 'DAEDALUS Studio.exe')), 'OLD-EXE');     // EBUSY surface skipped
  assert.equal(exists(path.join(inst, '.update-staged')), false);
});
