// systemAccess — permission-gated machine access for the chat agent.
// Every handler re-reads the agentPermissions switches from settings BEFORE
// doing anything, and returns { ok:false, reason } instead of throwing for
// permission denials (the renderer renders the exact switch to flip).
// Gated: sys:exec (shell), sys:open, fs:list/read/write/search, folder:pick.
'use strict';
import { ipcMain, dialog, BrowserWindow, shell } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { loadSettings } from './settingsFile';
import { checkPathSandbox, sandboxErrorMessage } from './sandbox';

export interface AgentPermissions {
  autopilot: boolean;
  folders: boolean;
  web: boolean;
  computer: boolean;
  revit: boolean;
  memory: boolean;
  rawThinking: boolean;
}

export const DEFAULT_PERMISSIONS: AgentPermissions = {
  autopilot: true,
  folders: true,
  web: true,
  computer: false,
  revit: true,
  memory: true,
  rawThinking: false,
};

const EXEC_TIMEOUT_MS = 30000;
const EXEC_MAX_OUTPUT = 200 * 1024;
const MAX_WRITE_BYTES = 2 * 1024 * 1024;
const SEARCH_MAX_RESULTS = 80;
const SEARCH_MAX_FILE_BYTES = 512 * 1024;

export function readPermissions(): AgentPermissions {
  const raw = loadSettings();
  const p = (raw && (raw as Record<string, unknown>).agentPermissions) || {};
  const rec = p as Record<string, unknown>;
  return {
    autopilot: rec.autopilot !== false,
    folders: rec.folders !== false,
    web: rec.web !== false,
    computer: rec.computer === true,
    revit: rec.revit !== false,
    memory: rec.memory !== false,
    rawThinking: rec.rawThinking === true,
  };
}

export function readGrantedFolders(): string[] {
  const raw = loadSettings();
  const ws = ((raw as Record<string, unknown>).workspace || {}) as Record<string, unknown>;
  const folders = ws.folders;
  if (!Array.isArray(folders)) return [];
  return folders.filter((f): f is string => typeof f === 'string' && f.length > 1);
}

export function readAttachedFiles(): string[] {
  const raw = loadSettings();
  const ws = ((raw as Record<string, unknown>).workspace || {}) as Record<string, unknown>;
  const files = ws.attachedFiles;
  if (!Array.isArray(files)) return [];
  return files.filter((f): f is string => typeof f === 'string' && f.length > 1);
}

function gate(permission: AgentPermissions[keyof AgentPermissions], switchName: string): { ok: true } | { ok: false; reason: string } {
  return permission ? { ok: true } : { ok: false, reason: 'permission-off:' + switchName };
}

function sandboxFor(target: string): { ok: true } | { ok: false; reason: string } {
  const perms = readPermissions();
  const check = checkPathSandbox(target, readGrantedFolders(), {
    allowAll: perms.computer,
    foldersPermission: perms.folders,
    extraPaths: readAttachedFiles(),
  });
  return check.ok ? { ok: true } : { ok: false, reason: sandboxErrorMessage(check.reason) };
}

function isDir(p: string): boolean {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

export function registerSystemAccessHandlers(): void {
  // ---- Shell (computer switch) ------------------------------------------------
  ipcMain.handle('sys:exec', async (_, command: string) => {
    const g = gate(readPermissions().computer, 'computer');
    if (!g.ok) return { ok: false, reason: g.reason };
    const cmd = String(command || '').trim();
    if (!cmd) return { ok: false, reason: 'Empty command.' };
    return await new Promise((resolve) => {
      exec(cmd, { timeout: EXEC_TIMEOUT_MS, maxBuffer: EXEC_MAX_OUTPUT, windowsHide: true }, (err, stdout, stderr) => {
        resolve({
          ok: true, // the command RAN; its own failure is in the payload
          ran: true,
          code: err && typeof (err as NodeJS.ErrnoException & { code?: number }).code === 'number' ? (err as unknown as { code: number }).code : err ? 1 : 0,
          stdout: String(stdout || '').slice(0, EXEC_MAX_OUTPUT),
          stderr: String(stderr || '').slice(0, EXEC_MAX_OUTPUT),
          error: err && !stdout && !stderr ? String(err.message).slice(0, 500) : undefined,
        });
      });
    });
  });

  // ---- Open a file / folder / URL with the OS (computer switch) ---------------
  ipcMain.handle('sys:open', async (_, target: string) => {
    const g = gate(readPermissions().computer, 'computer');
    if (!g.ok) return { ok: false, reason: g.reason };
    const t = String(target || '').trim();
    if (!t) return { ok: false, reason: 'Empty target.' };
    try {
      if (/^https?:\/\//i.test(t)) {
        await shell.openExternal(t);
        return { ok: true, opened: t };
      }
      const check = sandboxFor(t);
      if (!check.ok) return { ok: false, reason: check.reason };
      if (!fs.existsSync(t)) return { ok: false, reason: 'Path does not exist: ' + t };
      const r = await shell.openPath(t);
      return r ? { ok: false, reason: r } : { ok: true, opened: t };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  });

  // ---- Folder picker → grants the folder as agent workspace -------------------
  ipcMain.handle('folder:pick', async () => {
    const win = BrowserWindow.getAllWindows()[0];
    const res = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Grant DAEDALUS a project folder',
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    return { canceled: false, folder: res.filePaths[0] };
  });

  // ---- File multi-select (chat attachments) ------------------------------------
  ipcMain.handle('files:pick', async () => {
    const win = BrowserWindow.getAllWindows()[0];
    const res = await dialog.showOpenDialog(win, {
      properties: ['openFile', 'multiSelections'],
      title: 'Attach files to chat',
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    return { canceled: false, files: res.filePaths };
  });

  // ---- fs:list (folders switch + sandbox) ---------------------------------------
  ipcMain.handle('fs:list', async (_, dirPath: string) => {
    if (!isDir(dirPath)) return { ok: false, reason: 'Not a directory: ' + dirPath };
    const check = sandboxFor(dirPath);
    if (!check.ok) return { ok: false, reason: check.reason };
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      const items = entries.slice(0, 500).map((e) => {
        let size: number | undefined;
        try { size = e.isDirectory() ? undefined : fs.statSync(path.join(dirPath, e.name)).size; } catch { /* raced */ }
        return { name: e.name, dir: e.isDirectory(), size };
      });
      return { ok: true, items };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  });

  // ---- fs:read -------------------------------------------------------------------
  ipcMain.handle('fs:read', async (_, filePath: string, maxBytes?: number) => {
    const check = sandboxFor(filePath);
    if (!check.ok) return { ok: false, reason: check.reason };
    try {
      const cap = Math.min(Math.max(Number(maxBytes) || 128 * 1024, 1024), 2 * 1024 * 1024);
      const buf = fs.readFileSync(filePath);
      const truncated = buf.length > cap;
      return { ok: true, content: buf.subarray(0, cap).toString('utf-8'), bytes: buf.length, truncated };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  });

  // ---- fs:write (writes inside granted folders; never overwrites silently) -------
  ipcMain.handle('fs:write', async (_, filePath: string, content: string) => {
    const check = sandboxFor(filePath);
    if (!check.ok) return { ok: false, reason: check.reason };
    const body = String(content ?? '');
    if (body.length > MAX_WRITE_BYTES) return { ok: false, reason: 'Content exceeds the 2 MB write cap.' };
    try {
      if (fs.existsSync(filePath)) return { ok: false, reason: 'Refusing to overwrite existing file: ' + filePath };
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, body, 'utf-8');
      return { ok: true, path: filePath, bytes: Buffer.byteLength(body, 'utf-8') };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  });

  // ---- fs:search (name glob under a root; depth-capped) ----------------------------
  ipcMain.handle('fs:search', async (_, rootDir: string, pattern: string) => {
    const check = sandboxFor(rootDir);
    if (!check.ok) return { ok: false, reason: check.reason };
    if (!isDir(rootDir)) return { ok: false, reason: 'Not a directory: ' + rootDir };
    const rx = safeGlob(pattern);
    if (!rx) return { ok: false, reason: 'Invalid search pattern.' };
    const results: Array<{ path: string; dir: boolean; size?: number }> = [];
    const walk = (dir: string, depth: number): void => {
      if (results.length >= SEARCH_MAX_RESULTS || depth > 4) return;
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (results.length >= SEARCH_MAX_RESULTS) return;
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        const full = path.join(dir, e.name);
        if (rx.test(e.name)) {
          let size: number | undefined;
          try { size = e.isDirectory() ? undefined : fs.statSync(full).size; } catch { /* raced */ }
          results.push({ path: full, dir: e.isDirectory(), size });
        }
        if (e.isDirectory()) walk(full, depth + 1);
      }
    };
    walk(rootDir, 0);
    return { ok: true, matches: results };
  });
}

/** Translate a simple glob (foo*.ts, *.md, plan?) to a safe RegExp. */
export function safeGlob(pattern: string): RegExp | null {
  const p = String(pattern || '').trim();
  if (!p || p.length > 200) return null;
  let out = '';
  for (const ch of p) {
    if (ch === '*') out += '[^/\\\\]*';
    else if (ch === '?') out += '[^/\\\\]';
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  try { return new RegExp('^' + out + '$', 'i'); } catch { return null; }
}
