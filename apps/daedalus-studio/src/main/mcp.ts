// Real MCP (Model Context Protocol) client — speaks JSON-RPC 2.0 over stdio to
// the MCP servers that ship in this repo. Servers are spawned lazily, shared
// across calls, probed for real, and every failure is returned verbatim.
//
// v1.12 resolution rules (the bug this fixes): a definition must name the
// command that actually runs ON THIS MACHINE. The old table handed
// `architecture-mcp` to `npx -y` (network) and `ml-systems-mcp` to a bare
// `python` (whatever is on PATH — here the hermes venv, which has no
// `mcp.server.fastmcp`), so a fleet of working local servers read as
// "disabled/broken" in the app. Every entry now resolves against the repo on
// disk first, names its interpreter explicitly (measured, not assumed), and
// reports the missing runtime honestly when nothing resolves.

import { spawn, spawnSync, ChildProcess } from 'child_process';
import * as fs from 'fs';
import { app, BrowserWindow } from 'electron';
import type { IpcMain } from 'electron';
import { loadSettings, saveSettings } from './settingsFile';
import {
  resolveFleet, pickPython, pythonCandidates, findRepoFile, runChainSteps,
  type MCPServerDef, type ResolveEnv, type ChainStep, type ChainStepResult, type ChainExtract, type ChainReport,
} from './mcpResolve';

export type { ChainStep, ChainStepResult, ChainExtract, ChainReport };

const app_isPackaged = () => { try { return app.isPackaged; } catch { return false; } };

// Newline used for MCP stdio framing (escaped here so it survives any transport)
const NL = String.fromCharCode(10);

import * as path from 'path';

const CALL_TIMEOUT = 120000;
const PROBE_TIMEOUT = 15000;
const LIST_TIMEOUT = 25000;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
}

// A repo checkout is the only copy that carries node_modules, so a built server
// there beats the resources snapshot. That snapshot ships code WITHOUT its
// dependencies, which is what made the installed app's `revit-mcp` die with
// `Cannot find package '@modelcontextprotocol/sdk'` (exit code 1) — Revit was
// unreachable for no reason other than server resolution order.
function repoRoots(): string[] {
  const roots = [process.cwd()];
  try {
    roots.push(path.join(app.getPath('desktop'), 'deadalus'));
  } catch { /* not ready yet */ }
  const home = process.env.USERPROFILE || process.env.HOME || '';
  if (home) roots.push(path.join(home, 'Desktop', 'deadalus'));
  return roots;
}

/** Absolute path of the first existing `rel` under a known repo root. */
function repoFile(rel: string): string | null {
  return findRepoFile(repoRoots(), rel);
}

function resolveEnv(): ResolveEnv {
  let resourcesPath = '';
  try { resourcesPath = process.resourcesPath || ''; } catch { /* not packaged */ }
  return { roots: repoRoots(), packaged: app_isPackaged(), resourcesPath, pythonBin: pythonBin() };
}

// ---- Interpreters ---------------------------------------------------------
// A Python interpreter is only usable by the FastMCP servers when it can import
// `mcp.server.fastmcp`. Picking "the first python on PATH" is how those four
// servers silently died, so the choice is measured once and cached.
let cachedPython: string | null = null;

function hasFastmcp(bin: string): boolean {
  try {
    const r = spawnSync(bin, ['-c', 'import mcp.server.fastmcp'], { timeout: 8000, windowsHide: true });
    return r.status === 0;
  } catch {
    return false;
  }
}

/** The interpreter that can actually import FastMCP, else the first one on disk. */
function pythonBin(): string {
  if (cachedPython) return cachedPython;
  cachedPython = pickPython(
    pythonCandidates(process.env.LOCALAPPDATA || '', process.env.USERPROFILE || process.env.HOME || ''),
    hasFastmcp,
  );
  return cachedPython;
}// ---- Built-in fleet -------------------------------------------------------
// The definitions come from mcpResolve.resolveFleet(), which names the command
// that actually runs on THIS machine. An entry whose entry point is absent is
// not registered at all — the UI then never shows a server that cannot exist.
const BUILTIN_SERVERS: Record<string, MCPServerDef> = resolveFleet(resolveEnv());

// ---- Dynamic registry (v1.3): built-ins + user-defined servers from settings.
// Settings shape: mcpServers: [{ id, name, command, args, cwd, enabled }].
// Custom ids may NOT shadow built-ins; disabling a built-in is allowed.
interface CustomServerDef extends MCPServerDef {
  id: string;
  name?: string;
  enabled: boolean;
}

export interface RegistryEntry extends MCPServerDef {
  id: string;
  name: string;
  builtin: boolean;
  enabled: boolean;
}

function customServers(): CustomServerDef[] {
  try {
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? raw.mcpServers : [];
    return list
      .filter((s: unknown): s is Record<string, unknown> => !!s && typeof s === 'object')
      .map((s) => ({
        id: String(s.id || '').trim(),
        name: typeof s.name === 'string' ? s.name : undefined,
        command: String(s.command || '').trim(),
        args: Array.isArray(s.args) ? s.args.map(String) : [],
        cwd: typeof s.cwd === 'string' && s.cwd ? s.cwd : undefined,
        enabled: s.enabled !== false,
      }))
      .filter((s) => s.id && s.command && !BUILTIN_SERVERS[s.id]);
  } catch {
    return [];
  }
}

function registry(): RegistryEntry[] {
  const out: RegistryEntry[] = Object.entries(BUILTIN_SERVERS).map(([id, def]) => ({
    id, name: id, builtin: true, enabled: builtinEnabled()[id] !== false, ...def,
  }));
  for (const c of customServers()) {
    out.push({ id: c.id, name: c.name || c.id, builtin: false, enabled: c.enabled, command: c.command, args: c.args, cwd: c.cwd });
  }
  return out;
}

// Built-in enable flags live in the same settings list (enabled:false rows with
// a builtin id are respected; the def itself is not overridable). A server that
// resolves on this machine is enabled unless the user explicitly turned it off —
// shipping the whole fleet "off" is what made MCP look broken.
function builtinEnabled(): Record<string, boolean> {
  const defaults: Record<string, boolean> = {};
  for (const id of Object.keys(BUILTIN_SERVERS)) defaults[id] = true;
  try {
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? raw.mcpServers : [];
    const flags: Record<string, boolean> = { ...defaults };
    for (const s of list) {
      if (s && typeof s === 'object' && typeof (s as { id?: unknown }).id === 'string' && BUILTIN_SERVERS[(s as { id: string }).id]) {
        flags[(s as { id: string }).id] = (s as { enabled?: unknown }).enabled !== false;
      }
    }
    return flags;
  } catch {
    return defaults;
  }
}

function getDef(server: string): MCPServerDef {
  const entry = registry().find((r) => r.id === server);
  if (!entry) {
    throw new Error('Unknown MCP server: ' + server + '. Available: ' + registry().map((r) => r.id).join(', '));
  }
  if (!entry.enabled) {
    throw new Error('MCP server "' + server + '" is disabled — enable it in MCP Mesh (or Settings → MCP Servers).');
  }
  return entry;
}

const processes = new Map<string, ChildProcess>();
const pending = new Map<string, Map<number, PendingRequest>>();
const buffers = new Map<string, string>();
const nextId = new Map<string, number>();
// Per-server stderr tail: the honest reason a server died, shown verbatim in the
// UI instead of a silent stall.
const stderrTail = new Map<string, string[]>();
const initialized = new Set<string>();
// Aggregated tools/list cache (mcp:all-tools) — short TTL, invalidated on change
let allToolsCache: Array<{ server: string; name: string; description?: string }> | null = null;
let allToolsCacheAt = 0;

export interface McpTrafficEvent {
  at: string;
  server: string;
  dir: 'in' | 'out' | 'exit';
  method?: string;
  ok?: boolean;
  ms?: number;
  detail?: string;
}

function emitTraffic(evt: Omit<McpTrafficEvent, 'at'>): void {
  try {
    const payload: McpTrafficEvent = { at: new Date().toISOString(), ...evt };
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send('mcp:traffic', payload);
    }
  } catch { /* no window yet — the console simply misses early frames */ }
}

function noteStderr(server: string, chunk: string): void {
  const lines = chunk.split(NL).map((l) => l.trim()).filter(Boolean);
  const ring = stderrTail.get(server) || [];
  ring.push(...lines);
  while (ring.length > 24) ring.shift();
  stderrTail.set(server, ring);
}

export function mcpStderr(server: string): string[] {
  return stderrTail.get(server) || [];
}

function rejectAll(server: string, err: Error) {
  const map = pending.get(server);
  if (map) {
    for (const [, p] of map) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    map.clear();
  }
}

function ensureServer(server: string): ChildProcess {
  const existing = processes.get(server);
  if (existing && existing.stdin && !existing.killed) return existing;
  return spawnServer(server, getDef(server));
}

/**
 * Spawn a server from an explicit definition. Probing must work on a server the
 * user has switched OFF (the fleet board reports "this would work"), so the
 * enabled-gated `getDef()` path is deliberately not the only way in.
 */
function spawnServer(server: string, def: MCPServerDef): ChildProcess {
  const existing = processes.get(server);
  if (existing && existing.stdin && !existing.killed) return existing;

  const child = spawn(def.command, spawnArgsFor(def), {
    cwd: def.cwd || process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: { ...process.env },
    // windowsHide silences console flashes; quoting below is the important part:
    // with shell:true on Windows, args are concatenated unquoted, so any path
    // containing spaces ("DAEDALUS Studio") breaks the spawned command.
    windowsHide: true,
  });

  const reqMap = new Map<number, PendingRequest>();
  pending.set(server, reqMap);
  buffers.set(server, '');
  initialized.delete(server);
  emitTraffic({ server, dir: 'out', method: 'spawn', detail: def.command + ' ' + def.args.join(' ') });

  child.stdout!.setEncoding('utf-8');
  child.stdout!.on('data', (chunk: string) => {
    const buf = (buffers.get(server) || '') + chunk;
    // MCP stdio framing: newline-delimited JSON-RPC messages
    const lines = buf.split(NL);
    buffers.set(server, lines.pop() || '');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed) as { id?: number; result?: unknown; error?: { message?: string } };
        if (typeof msg.id === 'number' && reqMap.has(msg.id)) {
          const p = reqMap.get(msg.id)!;
          reqMap.delete(msg.id);
          clearTimeout(p.timer);
          const ms = Date.now() - (p as PendingRequest & { sentAt?: number }).sentAt!;
          if (msg.error) {
            emitTraffic({ server, dir: 'in', ok: false, ms, detail: msg.error.message || 'error' });
            p.reject(new Error(msg.error.message || 'MCP error'));
          } else {
            emitTraffic({ server, dir: 'in', ok: true, ms, detail: (p as PendingRequest & { method?: string }).method });
            p.resolve(msg.result);
          }
        }
      } catch {
        // non-JSON line (server log noise) - ignore
      }
    }
  });

  child.stderr!.setEncoding('utf-8');
  child.stderr!.on('data', (chunk: string) => {
    noteStderr(server, chunk);
    console.error('[' + server + ' stderr]', chunk.trim());
  });

  child.on('error', (err) => {
    noteStderr(server, err.message);
    emitTraffic({ server, dir: 'exit', ok: false, detail: err.message });
  });

  child.on('exit', (code, signal) => {
    initialized.delete(server);
    emitTraffic({ server, dir: 'exit', ok: code === 0, detail: 'code ' + code + (signal ? ' signal ' + signal : '') });
    rejectAll(server, new Error(
      'MCP server "' + server + '" exited with code ' + code +
      (mcpStderr(server).length ? ' — ' + mcpStderr(server).slice(-2).join(' | ') : ''),
    ));
    processes.delete(server);
  });

  processes.set(server, child);
  return child;
}

function request<T = unknown>(server: string, method: string, params: unknown, timeoutMs = CALL_TIMEOUT): Promise<T> {
  const child = ensureServer(server);
  const reqMap = pending.get(server)!;
  const id = (nextId.get(server) || 0) + 1;
  nextId.set(server, id);

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reqMap.delete(id);
      reject(new Error('MCP request timed out after ' + timeoutMs / 1000 + 's (' + method + ')'));
    }, timeoutMs);

    const entry: PendingRequest & { sentAt?: number; method?: string } = {
      resolve: resolve as (v: unknown) => void, reject, timer, sentAt: Date.now(), method,
    };
    reqMap.set(id, entry);
    emitTraffic({ server, dir: 'out', method, detail: '#' + id });
    try {
      child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + NL);
    } catch (err) {
      clearTimeout(timer);
      reqMap.delete(id);
      reject(new Error('Failed to write to MCP server: ' + (err instanceof Error ? err.message : String(err))));
    }
  });
}

function spawnArgsFor(def: MCPServerDef): string[] {
  // shell:true on Windows joins command+args verbatim; quote anything with spaces
  // (the install dir "C:\...\Programs\DAEDALUS Studio" would otherwise break spawn).
  return def.args.map((a) => (/\s/.test(a) ? '"' + a + '"' : a));
}

/** One initialize handshake per live process, then notifications/initialized. */
async function ensureInitialized(server: string): Promise<void> {
  if (initialized.has(server)) return;
  await request(server, 'initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'daedalus-studio', version: '1.12.0' },
  }, 15000).catch(() => undefined); // some servers tolerate calls without it; try anyway
  const child = processes.get(server);
  if (child && child.stdin) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + NL);
  initialized.add(server);
}

export interface MCPToolInfo {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface MCPToolResult {
  ok: true;
  text: string;
}

/** Call one tool for real. Throws with the server's own words on any failure. */
export async function callTool(server: string, tool: string, args: unknown, timeoutMs = CALL_TIMEOUT): Promise<MCPToolResult> {
  if (!server || !tool) throw new Error('mcp call requires "server" and "tool".');
  await ensureInitialized(server);
  const result = await request<{ content?: Array<{ type: string; text?: string }> }>(
    server, 'tools/call', { name: tool, arguments: (args as Record<string, unknown>) || {} }, timeoutMs,
  );
  const texts = (result.content || []).filter((c) => c.type === 'text').map((c) => c.text || '');
  return { ok: true, text: texts.join(NL) || 'Tool completed with no text output.' };
}

// ---- Probe / repair -------------------------------------------------------

export interface McpProbe {
  id: string;
  builtin: boolean;
  enabled: boolean;
  running: boolean;
  command: string;
  args: string[];
  cwd: string | null;
  ok: boolean;
  tools: string[];
  ms: number;
  error?: string;
  stderrTail: string[];
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Start the server if needed and ask it for its real tool list. This is the only
 * evidence the UI is allowed to call "working"; a server that cannot answer is
 * reported with its own stderr, never as an empty success.
 */
export async function probeServer(id: string, toolsTimeout = PROBE_TIMEOUT): Promise<McpProbe> {
  const entry = registry().find((r) => r.id === id);
  const started = Date.now();
  const base: McpProbe = {
    id,
    builtin: !!entry?.builtin,
    enabled: !!entry?.enabled,
    running: false,
    command: entry?.command || '',
    args: entry?.args || [],
    cwd: entry?.cwd || null,
    ok: false,
    tools: [],
    ms: 0,
    stderrTail: mcpStderr(id),
  };
  if (!entry) return { ...base, error: 'Unknown MCP server: ' + id, ms: Date.now() - started };
  try {
    // Probe the definition, not the enabled flag: the fleet board must be able
    // to say "this would work" about a server the user has switched off.
    const previous = processes.get(id);
    if (!previous || previous.killed || !previous.stdin) {
      processes.delete(id);
      spawnServer(id, entry);
    }
    await ensureInitialized(id);
    const res = await request<{ tools?: MCPToolInfo[] }>(id, 'tools/list', {}, toolsTimeout);
    const tools = (res.tools || []).map((t) => t.name);
    if (!tools.length) return { ...base, running: isRunning(id), error: 'server answered tools/list with zero tools', ms: Date.now() - started };
    emitTraffic({ server: id, dir: 'in', ok: true, detail: 'probe ' + tools.length + ' tools' });
    return { ...base, running: isRunning(id), ok: true, tools, ms: Date.now() - started, stderrTail: mcpStderr(id) };
  } catch (err) {
    return { ...base, running: isRunning(id), error: errorText(err), ms: Date.now() - started, stderrTail: mcpStderr(id) };
  }
}

export function isRunning(server: string): boolean {
  const child = processes.get(server);
  return !!(child && child.stdin && !child.killed);
}

/**
 * The version whose resolution rules changed. The migration below runs once per
 * version and is recorded in settings, so a user who switches the whole fleet
 * off afterwards keeps that choice forever — boot never re-enables anything.
 */
export const MCP_MIGRATION_VERSION = '1.12.0';

/** True when this build has not yet reconciled the stored fleet with reality. */
export function mcpMigrationPending(): boolean {
  try {
    return loadSettings().mcpMigration !== MCP_MIGRATION_VERSION;
  } catch {
    return false;
  }
}

/** Record that the one-time migration ran, whether or not it changed anything. */
export function markMcpMigrated(): void {
  try {
    const raw = loadSettings();
    raw.mcpMigration = MCP_MIGRATION_VERSION;
    saveSettings(raw);
  } catch { /* an unwritable settings file is reported by its own writer */ }
}

export interface McpRepairReport {
  enabled: string[];
  skipped: Array<{ id: string; reason: string }>;
  at: string;
}

/**
 * Turn on every built-in that really answers on this machine. A server that does
 * not answer keeps the user's setting — an explicit "off" is never overridden,
 * and a server needing Revit open is not re-enabled behind the user's back.
 */
export async function repairMcpServers(ids?: string[]): Promise<McpRepairReport> {
  const targets = (ids && ids.length ? ids : Object.keys(BUILTIN_SERVERS)).filter((id) => BUILTIN_SERVERS[id]);
  const probes = await Promise.all(targets.map((id) => probeServer(id).catch((err): McpProbe => ({
    id, builtin: true, enabled: false, running: false, command: '', args: [], cwd: null,
    ok: false, tools: [], ms: 0, error: errorText(err), stderrTail: mcpStderr(id),
  }))));
  const enabled: string[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];
  for (const p of probes) {
    if (p.ok) enabled.push(p.id);
    else skipped.push({ id: p.id, reason: p.error || 'did not answer tools/list' });
  }
  if (enabled.length) {
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? (raw.mcpServers as Array<Record<string, unknown>>).slice() : [];
    for (const id of enabled) {
      const row = list.find((s) => s && s.id === id);
      if (row) row.enabled = true;
      else list.push({ id, enabled: true });
    }
    raw.mcpServers = list;
    saveSettings(raw);
    allToolsCache = null;
  }
  return { enabled, skipped, at: new Date().toISOString() };
}

function stopServer(server: string): void {
  const child = processes.get(server);
  if (!child) return;
  try { child.kill(); } catch { /* already gone */ }
  processes.delete(server);
  initialized.delete(server);
  emitTraffic({ server, dir: 'exit', ok: true, detail: 'stopped by user' });
}

export function stopAllMcpServers(): void {
  for (const id of [...processes.keys()]) stopServer(id);
}

// ---- Cross-server chains ---------------------------------------------------
// Binding, extraction and the stop-on-failure loop live in mcpResolve (pure,
// tested); this half only supplies the real transport.

export async function runMcpChain(steps: ChainStep[]): Promise<ChainReport> {
  return runChainSteps(steps, async (server, tool, args) => (await callTool(server, tool, args)).text);
}

// ---- IPC -----------------------------------------------------------------

export function registerMCPHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('mcp:list-tools', async (_, server: string) => {
    try {
      await ensureInitialized(server);
      const result = await request<{ tools?: MCPToolInfo[] }>(server, 'tools/list', {}, LIST_TIMEOUT);
      return result.tools || [];
    } catch (err) {
      throw new Error('mcp:list-tools failed: ' + errorText(err));
    }
  });

  ipcMain.handle('mcp:call', async (_, server: string, tool: string, args: unknown) => {
    try {
      return await callTool(server, tool, args);
    } catch (err) {
      throw new Error('mcp:call(' + server + '.' + tool + ') failed: ' + errorText(err));
    }
  });

  ipcMain.handle('mcp:status', async (_, server: string) => {
    const entry = registry().find((r) => r.id === server);
    if (!entry) return { known: false, running: false };
    return {
      known: true,
      running: isRunning(server),
      command: entry.command + ' ' + entry.args.join(' '),
      stderrTail: mcpStderr(server),
    };
  });

  // ---- Dynamic registry management (v1.3) --------------------------------
  ipcMain.handle('mcp:list-servers', async () => {
    const entries = registry();
    return Promise.all(entries.map(async (entry) => {
      let toolCount: number | null = null;
      try {
        if (isRunning(entry.id)) {
          await ensureInitialized(entry.id);
          const res = await request<{ tools?: MCPToolInfo[] }>(entry.id, 'tools/list', {}, 8000);
          toolCount = (res.tools || []).length;
        }
      } catch { toolCount = null; }
      return {
        id: entry.id, name: entry.name, builtin: entry.builtin, enabled: entry.enabled,
        command: entry.command, args: entry.args, cwd: entry.cwd || null,
        running: isRunning(entry.id), toolCount, stderrTail: mcpStderr(entry.id),
      };
    }));
  });

  ipcMain.handle('mcp:add-server', async (_, def: { id?: unknown; name?: unknown; command?: unknown; args?: unknown; cwd?: unknown }) => {
    const id = String(def?.id || '').trim();
    const command = String(def?.command || '').trim();
    if (!/^[a-z0-9][a-z0-9_-]{1,40}$/i.test(id)) throw new Error('Server id must be 2-41 letters/digits/dash (got "' + id + '").');
    if (!command) throw new Error('A command is required (e.g. "node", "npx", "python").');
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? raw.mcpServers.slice() : [];
    if (list.some((s: { id?: unknown }) => s && s.id === id) || BUILTIN_SERVERS[id]) {
      throw new Error('Server id "' + id + '" already exists.');
    }
    list.push({
      id,
      name: typeof def?.name === 'string' && def.name ? def.name : id,
      command,
      args: Array.isArray(def?.args) ? def.args.map(String) : [],
      cwd: typeof def?.cwd === 'string' && def.cwd ? def.cwd : undefined,
      enabled: true,
    });
    raw.mcpServers = list;
    saveSettings(raw);
    allToolsCache = null;
    return { ok: true, id };
  });

  ipcMain.handle('mcp:remove-server', async (_, id: string) => {
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? raw.mcpServers : [];
    const entry = list.find((s: { id?: unknown }) => s && s.id === id);
    if (!entry) throw new Error('Server "' + id + '" not found.');
    if (BUILTIN_SERVERS[id]) {
      // Built-ins are permanent; removing them just disables.
      entry.enabled = false;
      raw.mcpServers = list;
      saveSettings(raw);
      allToolsCache = null;
      return { ok: true, id, disabled: true };
    }
    raw.mcpServers = list.filter((s: { id?: unknown }) => s && s.id !== id);
    saveSettings(raw);
    allToolsCache = null;
    return { ok: true, id };
  });

  ipcMain.handle('mcp:toggle-server', async (_, id: string, enabled: boolean) => {
    const raw = loadSettings();
    const list = Array.isArray(raw.mcpServers) ? raw.mcpServers.slice() : [];
    const entry = list.find((s: { id?: unknown }) => s && s.id === id);
    if (entry) entry.enabled = enabled !== false;
    else list.push({ id, enabled: enabled !== false });
    raw.mcpServers = list;
    saveSettings(raw);
    allToolsCache = null;
    if (enabled === false) stopServer(id);
    return { ok: true, id, enabled: enabled !== false };
  });

  // ---- v1.12 fleet surface -----------------------------------------------
  ipcMain.handle('mcp:probe', async (_, id: string) => probeServer(id));

  ipcMain.handle('mcp:probe-all', async () => {
    const ids = registry().map((r) => r.id);
    const probes = await Promise.all(ids.map((id) => probeServer(id).catch((err): McpProbe => ({
      id, builtin: !!BUILTIN_SERVERS[id], enabled: false, running: false, command: '', args: [], cwd: null,
      ok: false, tools: [], ms: 0, error: errorText(err), stderrTail: mcpStderr(id),
    }))));
    allToolsCache = null;
    return probes;
  });

  ipcMain.handle('mcp:repair', async (_, ids?: string[]) => repairMcpServers(ids));

  ipcMain.handle('mcp:start', async (_, id: string) => {
    const entry = registry().find((r) => r.id === id);
    if (!entry) throw new Error('Unknown MCP server: ' + id);
    spawnServer(id, entry);
    return { ok: true, id, running: isRunning(id) };
  });

  ipcMain.handle('mcp:stop', async (_, id: string) => {
    stopServer(id);
    return { ok: true, id, running: false };
  });

  ipcMain.handle('mcp:stop-all', async () => {
    stopAllMcpServers();
    return { ok: true };
  });

  ipcMain.handle('mcp:chain', async (_, steps: ChainStep[]) => runMcpChain(steps));

  // Aggregated tools/list across all ENABLED servers (spawn-on-demand, cached).
  // Servers are asked in PARALLEL: twelve sequential 10 s waits made the first
  // chat message feel hung, which is indistinguishable from "MCP is broken".
  ipcMain.handle('mcp:all-tools', async () => {
    const now = Date.now();
    if (allToolsCache && now - allToolsCacheAt < 15000) return allToolsCache;
    const catalog: Array<{ server: string; name: string; description?: string }> = [];
    const errors: string[] = [];
    const enabled = registry().filter((r) => r.enabled);
    const results = await Promise.all(enabled.map(async (entry) => {
      try {
        await ensureInitialized(entry.id);
        const res = await request<{ tools?: MCPToolInfo[] }>(entry.id, 'tools/list', {}, 10000);
        return { entry, tools: res.tools || [] };
      } catch (err) {
        return { entry, tools: [], error: errorText(err) };
      }
    }));
    for (const r of results) {
      if (r.error) { errors.push(r.entry.id + ': ' + r.error); continue; }
      for (const t of r.tools) catalog.push({ server: r.entry.id, name: t.name, description: t.description });
    }
    if (!catalog.length && errors.length) throw new Error('No MCP tools available — ' + errors.slice(0, 3).join(' | '));
    allToolsCache = catalog;
    allToolsCacheAt = now;
    return catalog;
  });
}
