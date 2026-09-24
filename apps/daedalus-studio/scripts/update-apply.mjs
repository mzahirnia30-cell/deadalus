#!/usr/bin/env node
// update-apply.mjs — DAEDALUS Studio's in-place update engine (v1.9.4).
//
// Why this exists: NSIS /S installs hang on file locks (observed twice on this
// machine), electron-updater needs hosting we don't have, and gh isn't installed.
// The install dir (%LOCALAPPDATA%\Programs\DAEDALUS Studio) is user-owned, so a
// staged file-swap is both possible and fast: stage while running, swap after
// death via a detached worker, keep a backup, update the registry ledger.
//
// Modes (argv[1]):
//   --write-version [--app-dir D]           write build-info/version.json from package.json
//   --check --install D [--dist-release D] [--reg-dump-file F]
//                                            installed vs latest ledger → one JSON line
//   --stage --source S --install D [--force]  copy source → <install>/.update-staged (NDJSON progress)
//   --execute-staged --install D --prev-ver X --new-ver Y [--wait-pid N]
//                                            wait for pid, swap, registry, ledger, backup kept
//   --rollback --install D [--wait-pid N]    restore resources.bak-*
//   workerArgs() exports the argv for the two worker modes.
//
// Contract: test/updateContract.test.mjs. Every mode prints exactly one final
// JSON line {ok:true,...} or {ok:false,error|reason} and sets exitCode accordingly.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UNINSTALL_ROOT = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
const STAGED_DIRNAME = '.update-staged';
const APP_EXE = 'DAEDALUS Studio.exe'; // productName — the installed launcher

// When this engine is spawned by the app it runs as ELECTRON_RUN_AS_NODE, which
// KEEPS Electron's asar fs-layer alive: a bare `resources/app.asar` path is then
// treated as an archive directory (proven live 2026-09-23: stat → size 0,
// isDir true) and plain copies/swaps die with a asar-flavoured ENOENT. Opt out
// in-process as well — this flag is honored per-call (verified), so the engine
// is correct even if a caller forgets ELECTRON_NO_ASAR.
if (process.versions && process.versions.electron) {
  process.noAsar = true;
}

/**
 * Bring the app back after a successful swap/rollback. The detached worker
 * exists precisely so it can outlive the old process and do this; a failure to
 * relaunch is reported (`relaunch: false`), never hidden.
 */
export function relaunchInstalledApp(installDir) {
  try {
    if (!installDir) return false; // fixtures / missing flag must never spawn
    const exe = path.join(installDir, APP_EXE);
    if (!fs.existsSync(exe)) return false;
    const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {}); // late spawn errors must not crash the worker
    child.unref();
    return true;
  } catch {
    return false;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const engineDir = path.dirname(fileURLToPath(import.meta.url)); // scripts/ (dev) or resources/update (shipped)
const appRootDir = path.resolve(engineDir, '..');

// ---------- version arithmetic ----------------------------------------------
export function parseVersion(v) {
  const core = String(v ?? '').trim().replace(/^v/i, '');
  return core.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
}
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}
export function gate({ sourceVersion, installedVersion, force }) {
  if (!sourceVersion) return { ok: false, reason: 'source version unknown (build-info missing — use force to override)' };
  if (!installedVersion) return { ok: true, reason: 'fresh install target' };
  const cmp = compareVersions(sourceVersion, installedVersion);
  if (cmp > 0) return { ok: true, reason: `${installedVersion} → ${sourceVersion}` };
  if (cmp === 0) {
    return force
      ? { ok: true, reason: `re-applying ${sourceVersion} (forced)` }
      : { ok: false, reason: `already on ${sourceVersion} (use force to re-apply)` };
  }
  return { ok: false, reason: `source ${sourceVersion} is older than installed ${installedVersion} (downgrade refused)` };
}

// ---------- build-info (the version file both sides read) --------------------
export async function writeBuildInfo(appDir, version) {
  const dir = path.join(appDir, 'build-info');
  await fs.promises.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'version.json');
  const payload = { version: String(version), builtAt: new Date().toISOString() };
  await fs.promises.writeFile(file, JSON.stringify(payload, null, 2) + '\n');
  return { path: file, version: String(version) };
}
export function readVersionFile(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof j?.version === 'string' && j.version ? j.version : null;
  } catch {
    return null;
  }
}

// ---------- uninstall registry ------------------------------------------------
export function parseUninstallDump(text) {
  const entries = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^HKEY_/i.test(line)) {
      cur = { key: line, displayName: null, displayVersion: null, uninstallString: null };
      entries.push(cur);
      continue;
    }
    if (!cur) continue;
    const m = raw.match(/^\s+(\S+)\s+REG_[A-Z_]+\s+(.*)$/);
    if (!m) continue;
    const name = m[1].toLowerCase();
    const value = m[2].trim();
    if (name === 'displayname') cur.displayName = value;
    else if (name === 'displayversion') cur.displayVersion = value;
    else if (name === 'uninstallstring') cur.uninstallString = value;
  }
  return entries.filter((e) => e.uninstallString || e.displayName);
}
const norm = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
export function pickUninstallEntry(entries, installDir) {
  const target = norm(installDir);
  if (!target) return null;
  return entries.find((e) => e.uninstallString && norm(e.uninstallString).includes(target)) || null;
}
export function listZombies(entries, installDir) {
  const target = norm(installDir);
  return entries.filter((e) => !(e.uninstallString && norm(e.uninstallString).includes(target)));
}
export function regAddVersionCommands(key, version) {
  const v = String(version);
  return [
    ['add', key, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', v, '/f'],
    ['add', key, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', `DAEDALUS Studio ${v}`, '/f'],
  ];
}
function queryUninstallDump() {
  if (process.platform !== 'win32') return '';
  try {
    const r = spawnSync('reg', ['query', UNINSTALL_ROOT, '/s'], { encoding: 'utf8', timeout: 8000 });
    return r.stdout || '';
  } catch {
    return '';
  }
}
function syncRegistry(installDir, version, warnings) {
  if (process.platform !== 'win32') return null;
  const entry = pickUninstallEntry(parseUninstallDump(queryUninstallDump()), installDir);
  if (!entry) return null;
  for (const cmd of regAddVersionCommands(entry.key, version)) {
    const r = spawnSync('reg', cmd, { encoding: 'utf8', timeout: 8000 });
    if (r.status !== 0) warnings.push(`registry ${cmd[2]} ${cmd[4]} failed: ${(r.stderr || '').trim()}`);
  }
  return entry.key;
}

// ---------- installed version chain ------------------------------------------
export function resolveInstalledVersion({ installDir, regDump }) {
  const buildInfo = readVersionFile(path.join(installDir, 'resources', 'build-info', 'version.json'));
  if (buildInfo) return { version: buildInfo, via: 'build-info' };
  try {
    const lu = JSON.parse(fs.readFileSync(path.join(installDir, '.last-update.json'), 'utf8'));
    if (typeof lu?.to === 'string' && lu.to) return { version: lu.to, via: 'last-update' };
  } catch { /* no ledger */ }
  const dump = regDump !== undefined ? regDump : queryUninstallDump();
  const entry = pickUninstallEntry(parseUninstallDump(dump), installDir);
  if (entry?.displayVersion) return { version: entry.displayVersion, via: 'registry' };
  return { version: null, via: 'unknown' };
}

// ---------- dist-release discovery (the version ledger lives here) ------------
export function distCandidates({ home, override }) {
  const list = [
    override,
    process.env.DAEDALUS_UPDATE_DIST,
    path.join(appRootDir, 'dist-release'),
    path.join(home || os.homedir(), 'Desktop', 'deadalus', 'apps', 'daedalus-studio', 'dist-release'),
    path.join(home || os.homedir(), 'deadalus', 'apps', 'daedalus-studio', 'dist-release'),
  ].filter(Boolean);
  return [...new Set(list)];
}
export function pickDistRelease(candidates, existsFn) {
  for (const c of candidates) {
    try {
      if (existsFn(path.join(c, 'latest.json'))) return c;
    } catch { /* keep looking */ }
  }
  return null;
}

// ---------- staging ------------------------------------------------------------
async function walk(dir) {
  // returns {files, bytes} for a directory tree
  let files = 0;
  let bytes = 0;
  for (const ent of await fs.promises.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const sub = await walk(p);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += (await fs.promises.stat(p)).size;
    }
  }
  return { files, bytes };
}
export async function stage({ sourceDir, installDir, emit }) {
  const say = (obj) => {
    if (typeof emit === 'function') emit(obj);
  };
  if (!fs.existsSync(sourceDir)) throw new Error(`source not found: ${sourceDir}`);
  const totals = await walk(sourceDir);
  const staged = path.join(installDir, STAGED_DIRNAME);
  await fs.promises.rm(staged, { recursive: true, force: true });
  await fs.promises.mkdir(staged, { recursive: true });
  const t0 = Date.now();
  let bytesDone = 0;
  let filesDone = 0;
  let lastEmit = 0;
  const copyTree = async (from, to) => {
    await fs.promises.mkdir(to, { recursive: true });
    for (const ent of await fs.promises.readdir(from, { withFileTypes: true })) {
      const src = path.join(from, ent.name);
      const dst = path.join(to, ent.name);
      if (ent.isDirectory()) {
        await copyTree(src, dst);
      } else {
        await fs.promises.copyFile(src, dst);
        filesDone += 1;
        bytesDone += (await fs.promises.stat(dst)).size;
        if (bytesDone - lastEmit >= 16 * 1024 * 1024 || filesDone >= totals.files) {
          lastEmit = bytesDone;
          say({ type: 'progress', stage: 'staging', bytesDone, bytesTotal: totals.bytes, filesDone, filesTotal: totals.files });
        }
      }
    }
  };
  await copyTree(sourceDir, staged);
  const result = { bytes: bytesDone, files: filesDone, ms: Date.now() - t0 };
  say({ type: 'staged', ...result });
  return result;
}

// ---------- the swap ------------------------------------------------------------
async function waitPidDeath(pid, timeoutMs) {
  if (!pid || Number.isNaN(Number(pid))) return { waited: false, ms: 0 };
  const target = Number(pid);
  const t0 = Date.now();
  for (;;) {
    let alive = true;
    try {
      process.kill(target, 0);
    } catch (err) {
      if (err.code === 'ESRCH') alive = false;
      // EPERM = alive but not ours; keep waiting
    }
    if (!alive) {
      // Windows releases image/file handles ~200–400ms AFTER the pid vanishes
      // (observed live 2026-09-23) — renaming or copying in that window = EBUSY.
      await sleep(800);
      return { waited: true, ms: Date.now() - t0 };
    }
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`wait for pid ${target} timed out after ${timeoutMs}ms (app did not exit)`);
    }
    await sleep(200);
  }
}

/** copyFile that survives transient Windows locks (EBUSY/EPERM: AV, explorer). */
export async function copyFileRetry(from, to, attempts = 5) {
  for (let i = 1; ; i += 1) {
    try {
      await fs.promises.copyFile(from, to);
      return;
    } catch (err) {
      const code = err && err.code;
      if ((code !== 'EBUSY' && code !== 'EPERM') || i >= attempts) throw err;
      await sleep(300 * i); // backoff while the holder (scanner/handle) lets go
    }
  }
}

export async function executeStaged({
  installDir,
  prevVer,
  newVer,
  waitPid = null,
  timeoutMs = 45000,
  injectFailAfterBackup = false, // test seam: forces the rollback path
}) {
  const staged = path.join(installDir, STAGED_DIRNAME);
  const resources = path.join(installDir, 'resources');
  const bak = path.join(installDir, `resources.bak-${prevVer}`);

  // prechecks — nothing mutates before they pass
  if (!fs.existsSync(path.join(staged, 'resources'))) {
    throw new Error(`staged resources missing — run --stage first (${staged})`);
  }
  const stagedVer = readVersionFile(path.join(staged, 'resources', 'build-info', 'version.json'));
  if (stagedVer && newVer && stagedVer !== String(newVer)) {
    throw new Error(`staged version ${stagedVer} != expected ${newVer} (incomplete or mixed staging)`);
  }

  await waitPidDeath(waitPid, timeoutMs); // the running app must be gone before renames

  const warnings = [];
  // A forced repair re-applies the SAME build: root payloads are byte-identical
  // (the ledger pins per-version SHA256s), and the exe/dll copies are the whole
  // EBUSY surface — skip them; the resources rename below is the real swap.
  const sameVer = Boolean(prevVer && newVer && String(prevVer) === String(newVer));
  if (fs.existsSync(bak)) await fs.promises.rm(bak, { recursive: true, force: true });
  try {
    await fs.promises.rename(resources, bak); // backup (rename = same volume, near-atomic)
    if (injectFailAfterBackup) throw new Error('injected failure after backup');
    await fs.promises.rename(path.join(staged, 'resources'), resources);
    // root payloads (exe/dll/pak/locales/…): additive overwrite, never a purge —
    // the NSIS uninstaller in the install root has no staged counterpart and survives.
    for (const ent of await fs.promises.readdir(staged, { withFileTypes: true })) {
      if (/^Uninstall/i.test(ent.name)) continue; // uninstaller guard
      if (sameVer) continue;                      // identical build — nothing to overwrite
      const from = path.join(staged, ent.name);
      const to = path.join(installDir, ent.name);
      if (ent.isDirectory()) await fs.promises.cp(from, to, { recursive: true, force: true });
      else await copyFileRetry(from, to);
    }
    const registryKey = syncRegistry(installDir, newVer, warnings);
    // Cleanup must never undo a GOOD swap (a locked staged file used to throw
    // into the rollback path) — defer it and say so in the ledger instead.
    try {
      await fs.promises.rm(staged, { recursive: true, force: true });
    } catch (cleanupErr) {
      warnings.push(`staged cleanup deferred: ${cleanupErr.message || cleanupErr}`);
    }
    await fs.promises.writeFile(
      path.join(installDir, '.last-update.json'),
      JSON.stringify({ from: prevVer, to: newVer, at: new Date().toISOString(), ok: true, warnings }, null, 2) + '\n'
    );
    const relaunch = relaunchInstalledApp(installDir);
    return { ok: true, from: prevVer, to: newVer, registry: registryKey, warnings, relaunch };
  } catch (err) {
    // roll back: the install must look exactly like it did before this attempt
    try {
      if (fs.existsSync(bak)) {
        if (fs.existsSync(resources)) await fs.promises.rm(resources, { recursive: true, force: true });
        await fs.promises.rename(bak, resources);
      }
      await fs.promises.writeFile(
        path.join(installDir, '.last-update.json'),
        JSON.stringify({ from: prevVer, to: newVer, at: new Date().toISOString(), ok: false, error: String(err.message || err) }, null, 2) + '\n'
      );
    } catch (restoreErr) {
      err.message += ` (restore also failed: ${restoreErr.message})`;
    }
    throw err;
  }
}

export async function rollback({ installDir, waitPid = null, timeoutMs = 45000 }) {
  const resources = path.join(installDir, 'resources');
  const entries = await fs.promises.readdir(installDir, { withFileTypes: true });
  const baks = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('resources.bak-'))
    .map((e) => e.name)
    .sort();
  if (!baks.length) throw new Error('no backup found — nothing to roll back');
  const bakName = baks[baks.length - 1];
  const prevVer = bakName.slice('resources.bak-'.length);
  const from = readVersionFile(path.join(resources, 'build-info', 'version.json'));
  await waitPidDeath(waitPid, timeoutMs);
  const discard = path.join(installDir, 'resources.to-discard');
  const warnings = [];
  await fs.promises.rm(discard, { recursive: true, force: true });
  await fs.promises.rename(resources, discard);
  try {
    await fs.promises.rename(path.join(installDir, bakName), resources);
  } catch (err) {
    await fs.promises.rename(discard, resources); // put it back
    throw err;
  }
  await fs.promises.rm(discard, { recursive: true, force: true });
  syncRegistry(installDir, prevVer, warnings);
  await fs.promises.writeFile(
    path.join(installDir, '.last-update.json'),
    JSON.stringify({ from, to: prevVer, at: new Date().toISOString(), ok: true, rollback: true, warnings }, null, 2) + '\n'
  );
  const relaunch = relaunchInstalledApp(installDir);
  return { ok: true, from, to: prevVer, relaunch };
}

// ---------- worker argv (what src/main/update.ts spawns) -----------------------
export function workerArgs({ mode, installDir, waitPid, prevVer, newVer }) {
  const base =
    mode === 'rollback'
      ? ['--rollback']
      : ['--execute-staged', '--prev-ver', String(prevVer ?? ''), '--new-ver', String(newVer ?? '')];
  return [...base, '--install', installDir, '--wait-pid', String(waitPid ?? '')];
}

// ---------- --check --------------------------------------------------------------
export async function check({ installDir, distReleaseDir, regDump }) {
  const installed = resolveInstalledVersion({ installDir, regDump });
  const dist = pickDistRelease(
    distCandidates({ home: os.homedir(), override: distReleaseDir }),
    fs.existsSync
  );
  let latest = null;
  let history = [];
  if (dist) {
    try {
      latest = JSON.parse(fs.readFileSync(path.join(dist, 'latest.json'), 'utf8'));
    } catch { /* broken ledger — reported as null */ }
    try {
      history = (await fs.promises.readdir(dist))
        .filter((n) => /^\d+\.\d+(\.\d+)*$/.test(n))
        .sort((a, b) => compareVersions(b, a));
    } catch { /* empty */ }
  }
  const installedV = installed.version || '0.0.0';
  const updateAvailable = Boolean(latest?.version && compareVersions(latest.version, installedV) > 0);
  const entries = parseUninstallDump(regDump !== undefined ? regDump : queryUninstallDump());
  return {
    ok: true,
    installed: installed.version,
    installedVia: installed.via,
    latest: latest?.version ?? null,
    updateAvailable,
    notes: latest?.notes ?? null,
    installer: latest?.installer ?? null,
    builtAt: latest?.builtAt ?? null,
    sourceDir: latest?.source && dist ? path.join(dist, latest.source) : null,
    history,
    distReleaseDir: dist,
    zombies: listZombies(entries, installDir).map((z) => ({ key: z.key, displayName: z.displayName, uninstallString: z.uninstallString })),
  };
}

// ---------- CLI -------------------------------------------------------------------
function emitLine(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}
function flag(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}
async function main() {
  const argv = process.argv.slice(2);
  const mode = (argv[0] || '').replace(/^--/, '');
  try {
    if (mode === 'write-version') {
      const appDir = flag(argv, '--app-dir') || appRootDir;
      const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
      const out = await writeBuildInfo(appDir, pkg.version);
      emitLine({ ok: true, ...out });
      return;
    }
    if (mode === 'check') {
      const installDir = flag(argv, '--install');
      if (!installDir) throw new Error('--install is required');
      const file = flag(argv, '--reg-dump-file');
      const regDump = file ? (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '') : undefined;
      const result = await check({ installDir, distReleaseDir: flag(argv, '--dist-release'), regDump });
      emitLine(result);
      return;
    }
    if (mode === 'stage') {
      const source = flag(argv, '--source');
      const installDir = flag(argv, '--install');
      if (!source || !installDir) throw new Error('--source and --install are required');
      const force = argv.includes('--force');
      const sourceVersion = readVersionFile(path.join(source, 'resources', 'build-info', 'version.json'));
      const installed = resolveInstalledVersion({ installDir });
      const g = gate({ sourceVersion, installedVersion: installed.version, force });
      if (!g.ok) {
        emitLine({ ok: false, reason: g.reason });
        process.exitCode = 1;
        return;
      }
      const st = await stage({
        sourceDir: source,
        installDir,
        emit: (line) => process.stdout.write(JSON.stringify(line) + '\n'),
      });
      emitLine({ ok: true, sourceVersion, installed: installed.version, ...st });
      return;
    }
    if (mode === 'execute-staged') {
      const installDir = flag(argv, '--install');
      if (!installDir) throw new Error('--install is required');
      const res = await executeStaged({
        installDir,
        prevVer: flag(argv, '--prev-ver'),
        newVer: flag(argv, '--new-ver'),
        waitPid: Number(flag(argv, '--wait-pid')),
      });
      emitLine(res);
      return;
    }
    if (mode === 'rollback') {
      const installDir = flag(argv, '--install');
      if (!installDir) throw new Error('--install is required');
      const res = await rollback({ installDir, waitPid: Number(flag(argv, '--wait-pid')) });
      emitLine(res);
      return;
    }
    if (mode === 'print-worker-args') {
      // one implementation of the worker argv — src/main/update.ts asks for it
      const args = workerArgs({
        mode: flag(argv, '--mode') === 'rollback' ? 'rollback' : 'execute',
        installDir: flag(argv, '--install'),
        waitPid: Number(flag(argv, '--wait-pid')),
        prevVer: flag(argv, '--prev-ver'),
        newVer: flag(argv, '--new-ver'),
      });
      emitLine({ ok: true, args });
      return;
    }
    emitLine({ ok: false, error: `unknown mode "${mode || '(none)'}" — see header of update-apply.mjs` });
    process.exitCode = 1;
  } catch (err) {
    // A failed swap/rollback must not leave the user WITHOUT an app: the main
    // process already quit (update:apply sends `restarting` first) and
    // executeStaged's rollback restored the install — so bring it back. Fixtures
    // have no exe (relaunchInstalledApp → false), so tests spawn nothing.
    let relaunch;
    if (mode === 'execute-staged' || mode === 'rollback') {
      relaunch = relaunchInstalledApp(flag(argv, '--install') || '');
    }
    emitLine({ ok: false, error: String(err?.message || err), ...(relaunch === undefined ? {} : { relaunch }) });
    process.exitCode = 1;
  }
}

const invokedDirectly = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invokedDirectly) await main();
