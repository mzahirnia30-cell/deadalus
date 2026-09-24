// update.ts — IPC surface of the in-place updater (v1.9.4).
//
// The engine (scripts/update-apply.mjs, shipped via extraResources to
// resources/update/) is the single implementation of staging, the swap, the
// rollback and the registry sync. This module only:
//   1. spawns it under system node when present (pickLauncher — a worker run
//      from process.execPath deadlocks its own exe swap), electron-as-node otherwise,
//   2. forwards its NDJSON progress to the renderer over `update:progress`,
//   3. hands the final swap to a DETACHED WORKER that waits for THIS process to
//      die before renaming resources/ — the running app holds app.asar open, so
//      only a fresh process can swap it (phase A/B of the plan).
// Every failure is returned as {ok:false, error} with the engine's own message;
// nothing is ever masked.
'use strict';
import { spawn, spawnSync } from 'child_process';
import { app, ipcMain, type WebContents } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

type Progress = {
  type: string;
  stage?: string;
  bytesDone?: number;
  bytesTotal?: number;
  filesDone?: number;
  filesTotal?: number;
  error?: string;
};

function engineFile(): string {
  const candidates = [
    path.join(process.resourcesPath, 'update', 'update-apply.mjs'), // packaged
    path.join(app.getAppPath(), 'scripts', 'update-apply.mjs'), // dev (`electron .`)
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new Error(`update engine not found (looked in: ${candidates.join(' | ')})`);
  return found;
}

function installDir(): string {
  return path.dirname(process.execPath);
}

function nodeEnv(): NodeJS.ProcessEnv {
  // The app's own electron.exe becomes a plain Node runtime for the engine —
  // works even on machines without node installed. ELECTRON_NO_ASAR disables
  // Electron's asar fs-layer in that child (otherwise a bare app.asar path is
  // treated as an archive dir and the staged copy dies with ENOENT — proven
  // live before this line existed); the engine also sets process.noAsar itself.
  return { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' };
}

type Launcher = { cmd: string; useNodeEnv: boolean };
let launcherCache: Launcher | null = null;
/**
 * Which binary runs the engine. System node FIRST: it holds no lock on
 * DAEDALUS Studio.exe, so the detached worker can replace the very file it
 * would otherwise be executing. Spawning the worker from process.execPath made
 * the swap's first root copy a deterministic EBUSY on its own image (proven
 * live twice, 2026-09-23 — the one-click path could never succeed). Without
 * system node, spawnWorker falls back to the freshly staged exe: same build,
 * different path, so the INSTALL exe stays replaceable (locks on the staged
 * source are shared reads and never block a copy).
 */
function pickLauncher(): Launcher {
  if (launcherCache) return launcherCache;
  try {
    const probe = spawnSync('node', ['-e', 'process.exit(0)'], { timeout: 4000, windowsHide: true });
    if (!probe.error && probe.status === 0) {
      launcherCache = { cmd: 'node', useNodeEnv: false };
      return launcherCache;
    }
  } catch { /* no usable system node — electron fallback below */ }
  launcherCache = { cmd: process.execPath, useNodeEnv: true };
  return launcherCache;
}
function engineLaunch(): { cmd: string; env: NodeJS.ProcessEnv } {
  const l = pickLauncher();
  return l.useNodeEnv
    ? { cmd: l.cmd, env: nodeEnv() }
    : { cmd: l.cmd, env: { ...process.env, ELECTRON_NO_ASAR: '1' } };
}

function parseLastJson(stdout: string): Record<string, unknown> | null {
  const lines = stdout.split('\n').filter((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      return JSON.parse(lines[i]);
    } catch {
      /* keep walking up */
    }
  }
  return null;
}

/** Run the engine, collect all NDJSON lines, resolve with the final JSON. */
function runEngine(
  args: string[],
  onLine?: (obj: Progress) => void,
  timeoutMs = 20000
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const launch = engineLaunch();
    const child = spawn(launch.cmd, [engineFile(), ...args], {
      env: launch.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`update engine timed out after ${timeoutMs}ms (${args[0]})`));
    }, timeoutMs);
    child.stdout.on('data', (buf: Buffer) => {
      const text = buf.toString('utf8');
      stdout += text;
      if (onLine) {
        for (const line of text.split('\n')) {
          if (!line.trim()) continue;
          try {
            onLine(JSON.parse(line) as Progress);
          } catch {
            /* partial line — the next chunk completes it; final JSON is re-parsed below */
          }
        }
      }
    });
    child.stderr.on('data', (buf: Buffer) => {
      stderr += buf.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const last = parseLastJson(stdout);
      if (last && typeof last.ok === 'boolean') {
        resolve(last); // {ok:false, reason|error} flows through unmangled
        return;
      }
      reject(new Error(`update engine crashed (exit ${code}): ${(stderr || stdout).trim().slice(-400)}`));
    });
  });
}

/** Ask the engine for the worker argv (one implementation of workerArgs). */
function workerArgsSync(opts: {
  mode: 'execute' | 'rollback';
  waitPid: number;
  prevVer?: string;
  newVer?: string;
}): string[] {
  const args = [
    '--print-worker-args',
    '--mode',
    opts.mode,
    '--install',
    installDir(),
    '--wait-pid',
    String(opts.waitPid),
  ];
  if (opts.prevVer) args.push('--prev-ver', opts.prevVer);
  if (opts.newVer) args.push('--new-ver', opts.newVer);
  const launch = engineLaunch();
  const r = spawnSync(launch.cmd, [engineFile(), ...args], {
    env: launch.env,
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  const last = parseLastJson(r.stdout || '');
  if (!last?.ok || !Array.isArray(last.args)) {
    throw new Error(`cannot build worker args: ${last?.error || (r.stderr || '').trim() || 'no output'}`);
  }
  return last.args as string[];
}

function spawnWorker(args: string[]): void {
  const launch = engineLaunch();
  let cmd = launch.cmd;
  let env = launch.env;
  if (cmd === process.execPath) {
    // No system node: never run the worker FROM the file it must overwrite —
    // the staged copy (fresh, just written by --stage) locks nothing we swap.
    const stagedExe = path.join(installDir(), '.update-staged', 'DAEDALUS Studio.exe');
    if (fs.existsSync(stagedExe)) {
      cmd = stagedExe;
      env = nodeEnv();
    }
  }
  const child = spawn(cmd, [engineFile(), ...args], {
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref(); // survives this app's exit — it IS the updater
}

export function registerUpdateHandlers(): void {
  // Installed vs latest (the dist-release/latest.json ledger) + zombie entries.
  ipcMain.handle('update:check', async () => {
    try {
      const res = await runEngine(['--check', '--install', installDir()]);
      return { ...res, running: app.getVersion(), engine: engineFile() };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        running: app.getVersion(),
      };
    }
  });

  // One-click apply: stage while running → detached worker swaps after death.
  ipcMain.handle('update:apply', async (event, force?: boolean) => {
    const sender: WebContents = event.sender;
    const send = (p: Progress) => {
      if (!sender.isDestroyed()) sender.send('update:progress', p);
    };
    try {
      const check = await runEngine(['--check', '--install', installDir()]);
      if (!check.ok) throw new Error(String(check.error || 'update check failed'));
      const latest = check.latest as string | null;
      if (!check.updateAvailable && !force) {
        return { ok: false, error: `already on ${latest || 'the latest version'} — use Repair to re-apply` };
      }
      if (!check.sourceDir) throw new Error('ledger has no win-unpacked source for this version');
      if (!check.installed) throw new Error('cannot determine the installed version (no build-info, ledger or registry)');

      send({ type: 'status', stage: 'staging' });
      const st = await runEngine(
        [
          '--stage',
          '--source',
          String(check.sourceDir),
          '--install',
          installDir(),
          ...(force ? ['--force'] : []),
        ],
        send,
        15 * 60 * 1000 // 285MB local copy — generous ceiling
      );
      if (!st.ok) throw new Error(String(st.reason || st.error || 'staging failed'));

      // Hand the swap to a worker that waits for THIS pid to disappear.
      const wargs = workerArgsSync({
        mode: 'execute',
        waitPid: process.pid,
        prevVer: String(check.installed),
        newVer: String(latest),
      });
      spawnWorker(wargs);
      send({ type: 'restarting', stage: 'restarting' });
      setTimeout(() => app.quit(), 500); // let the worker observe our exit
      return { ok: true, restarting: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      send({ type: 'error', error: message });
      return { ok: false, error: message };
    }
  });

  // Restore resources.bak-* — same worker pattern (the app must be gone too).
  ipcMain.handle('update:rollback', async (event) => {
    const sender: WebContents = event.sender;
    const send = (p: Progress) => {
      if (!sender.isDestroyed()) sender.send('update:progress', p);
    };
    try {
      const wargs = workerArgsSync({ mode: 'rollback', waitPid: process.pid });
      spawnWorker(wargs);
      send({ type: 'restarting', stage: 'restarting' });
      setTimeout(() => app.quit(), 500);
      return { ok: true, restarting: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      send({ type: 'error', error: message });
      return { ok: false, error: message };
    }
  });
}
