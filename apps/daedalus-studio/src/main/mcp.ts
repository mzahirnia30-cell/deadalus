// Real MCP (Model Context Protocol) client - speaks JSON-RPC 2.0 over stdio
// to the MCP servers that ship in this repo. Servers are spawned lazily and
// shared across calls. Honest failures: if a server cannot start, the error
// is returned verbatim, never masked.

import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import { app } from 'electron';
import type { IpcMain } from 'electron';
import { loadSettings, saveSettings } from './settingsFile';

const app_isPackaged = () => { try { return app.isPackaged; } catch { return false; } };

// Newline used for MCP stdio framing (escaped here so it survives any transport)
const NL = String.fromCharCode(10);
import * as path from 'path';
import * as net from 'net';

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
  for (const root of repoRoots()) {
    const candidate = path.join(root, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function revitServerDef(): MCPServerDef {
  // 1. A repo copy that can actually run (its node_modules is present).
  const sdk = repoFile(path.join('mcp-servers-for-revit', 'server', 'node_modules', '@modelcontextprotocol', 'sdk'));
  if (sdk) {
    const dir = path.dirname(path.dirname(path.dirname(sdk))); // <server>/node_modules/@mcp/sdk
    for (const entry of ['bundle.cjs', path.join('build', 'index.js'), path.join('build', 'bundle.cjs'), 'mcp-stdio.js', 'server.js']) {
      const entryPath = path.join(dir, entry);
      if (fs.existsSync(entryPath)) return { command: 'node', args: [entryPath], cwd: dir };
    }
  }
  // 2. Packaged app: single-file esbuild bundle shipped via extraResources
  // (no repo, no node_modules on the user's machine).
  if (app_isPackaged()) {
    // Shipped server code lives under resources/revit-mcp-server. Prefer the
    // built entry point; fall back to a bundle if one was ever produced. If
    // neither resolves we say so through the normal spawn error rather than
    // pointing at a file that was never shipped (the old bundle.cjs path).
    const resRoot = path.join(process.resourcesPath || '', 'revit-mcp-server');
    const candidates = [
      path.join(resRoot, 'build', 'index.js'),
      path.join(resRoot, 'bundle.cjs'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return { command: 'node', args: [candidate], cwd: resRoot };
    }
  }
  const repoServer = path.join(process.cwd(), 'mcp-servers-for-revit', 'server');
  const localBuild = path.join(repoServer, 'build', 'bundle.cjs');
  if (fs.existsSync(localBuild)) {
    return { command: 'node', args: [localBuild], cwd: repoServer };
  }
  const legacyBuild = path.join(repoServer, 'build', 'index.js');
  if (fs.existsSync(legacyBuild)) {
    return { command: 'node', args: [legacyBuild], cwd: repoServer };
  }
  return { command: 'npx', args: ['-y', 'mcp-server-for-revit'] };
}

interface MCPServerDef {
  command: string;
  args: string[];
  cwd?: string;
}

const BUILTIN_SERVERS: Record<string, MCPServerDef> = {
  // npx package published on npm - run from the architecture-mcp folder if vendored,
  // otherwise npx resolves the published package.
  'architecture-mcp': {
    command: 'npx',
    args: ['-y', 'architecture-mcp'],
  },
  // FastMCP python server. In the packaged app there is no repo — the tool's
  // Python dependency (fastmcp) cannot be assumed either, so the def is still
  // honest: it will spawn if python+fastmcp exist, else report a real error.
  'ml-systems-mcp': {
    command: 'python',
    args: [app_isPackaged()
      ? path.join(process.resourcesPath || '', 'ml-systems-mcp', 'server.py')
      : 'server.py'],
    cwd: app_isPackaged()
      ? path.join(process.resourcesPath || '', 'ml-systems-mcp')
      : path.join(process.cwd(), 'training', 'ml-systems-mcp'),
  },
  // Revit MCP bridge (plugin side must be running inside Revit 2026)
  // The bridge server is the TypeScript npm package in mcp-servers-for-revit/server.
  // In the repo we run its built index.js directly; in the packaged app (no repo
  // on disk) we fall back to the published npx package.
  'revit-mcp': revitServerDef(),
  // Prompt→Revit design server: parses FA/EN natural-language briefs into
  // scored creative concepts + chunked Revit command plans (zero-dep, Node).
  // Packaged builds ship it via extraResources; repo builds run from source.
  'revit-design-mcp': (() => {
    // Repo copy first: it is zero-dependency, and running it means design-engine
    // fixes take effect immediately instead of waiting for a re-package (the
    // installed app used to render a frozen snapshot of the engine).
    const local = repoFile(path.join('revit-design-mcp', 'src', 'index.js'));
    if (local) return { command: 'node', args: [local], cwd: path.dirname(path.dirname(local)) };
    return { command: 'node', args: [path.join(process.resourcesPath || '', 'revit-design-mcp', 'src', 'index.js')] };
  })(),
  // ---- v1.4 presets: real servers shipped in the deadalus repo. Each is
  // honest about its runtime: if Docker/Python is missing the spawn fails and
  // the UI shows the real error. None auto-start; enable in Settings → MCP.
  // `cwd` comes from a real repo location when one exists on disk; otherwise it is
  // left undefined and the spawn error names the missing runtime honestly.
  'daedalus-bim-studio': {
    command: 'python',
    args: ['-m', 'mcp_daedalus.server'],
    cwd: repoFile('daedalus-bim-studio') || undefined,
  },
  'energyplus-mcp': {
    command: 'python',
    args: ['-m', 'energyplus_mcp_server'],
    cwd: repoFile(path.join('energyplus-mcp', 'energyplus-mcp-server')) || undefined,
  },
  'revit-2026-mcp': {
    command: 'node',
    args: (() => {
      // Only a BUILT entry can run. The old fallback pointed at `src/index.ts`,
      // which Node cannot execute — a guaranteed MODULE_NOT_FOUND in the log.
      const built = repoFile(path.join('Revit-2026-MCP-Server', 'build', 'index.js'))
        || repoFile(path.join('Revit-2026-MCP-Server', 'dist', 'index.js'));
      if (built) return [built];
      return [path.join(process.resourcesPath || '', 'Revit-2026-MCP-Server', 'build', 'index.js')];
    })(),
  },
  'openbim-mcp': {
    // Node/TypeScript server — runs its TS entry via tsx (fails honestly if
    // tsx is not installed; the repo has it in devDependencies).
    command: 'npx',
    args: ['tsx', 'main.ts'],
    cwd: repoFile('openbim-mcp') || undefined,
  },
};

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
// a builtin id are respected; the def itself is not overridable).
function builtinEnabled(): Record<string, boolean> {
  // The deterministic prompt-to-design engine is part of Studio's core output,
  // so first launch must not render a broken dashboard because it is absent
  // from a user settings file. Users can still explicitly disable it later.
  const defaults: Record<string, boolean> = { 'revit-design-mcp': true };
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
    return { 'revit-design-mcp': true };
  }
}

function getDef(server: string): MCPServerDef {
  const entry = registry().find((r) => r.id === server);
  if (!entry) {
    throw new Error('Unknown MCP server: ' + server + '. Available: ' + registry().map((r) => r.id).join(', '));
  }
  if (!entry.enabled) {
    throw new Error('MCP server "' + server + '" is disabled — enable it in Settings → MCP Servers.');
  }
  return entry;
}

const processes = new Map<string, ChildProcess>();
const pending = new Map<string, Map<number, PendingRequest>>();
const buffers = new Map<string, string>();
const nextId = new Map<string, number>();
// Aggregated tools/list cache (mcp:all-tools) — short TTL, invalidated on change
let allToolsCache: Array<{ server: string; name: string; description?: string }> | null = null;
let allToolsCacheAt = 0;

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

  const def = getDef(server);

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
          if (msg.error) p.reject(new Error(msg.error.message || 'MCP error'));
          else p.resolve(msg.result);
        }
      } catch {
        // non-JSON line (server log noise) - ignore
      }
    }
  });

  child.stderr!.setEncoding('utf-8');
  child.stderr!.on('data', (chunk: string) => {
    console.error('[' + server + ' stderr]', chunk.trim());
  });

  child.on('exit', (code) => {
    rejectAll(server, new Error('MCP server "' + server + '" exited with code ' + code));
    processes.delete(server);
  });

  processes.set(server, child);
  return child;
}

function request<T = unknown>(server: string, method: string, params: unknown, timeoutMs = 60000): Promise<T> {
  const child = ensureServer(server);
  const reqMap = pending.get(server)!;
  const id = (nextId.get(server) || 0) + 1;
  nextId.set(server, id);

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reqMap.delete(id);
      reject(new Error('MCP request timed out after ' + timeoutMs / 1000 + 's (' + method + ')'));
    }, timeoutMs);

    reqMap.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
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

export interface MCPToolInfo {
  name: string;
  description?: string;
}

export function registerMCPHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('mcp:list-tools', async (_, server: string) => {
    try {
      const result = await request<{ tools?: MCPToolInfo[] }>(server, 'tools/list', {}, 20000);
      return result.tools || [];
    } catch (err) {
      throw new Error('mcp:list-tools failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  });

  ipcMain.handle('mcp:call', async (_, server: string, tool: string, args: unknown) => {
    try {
      // MCP lifecycle: initialize handshake before tools/call
      await request(server, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'daedalus-studio', version: '1.0.0' },
      }, 15000).catch(() => undefined); // some servers tolerate calls without it; try anyway
      const notification = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const child = processes.get(server);
      if (child && child.stdin) child.stdin.write(notification + NL);

      const result = await request<{ content?: Array<{ type: string; text?: string }> }>(
        server,
        'tools/call',
        { name: tool, arguments: (args as Record<string, unknown>) || {} },
        120000
      );
      const texts = (result.content || []).filter((c) => c.type === 'text').map((c) => c.text || '');
      return { ok: true, text: texts.join(NL) || 'Tool completed with no text output.' };
    } catch (err) {
      throw new Error('mcp:call(' + server + '.' + tool + ') failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  });

  ipcMain.handle('mcp:status', async (_, server: string) => {
    const entry = registry().find((r) => r.id === server);
    if (!entry) return { known: false, running: false };
    const child = processes.get(server);
    return { known: true, running: !!(child && child.stdin && !child.killed), command: entry.command + ' ' + entry.args.join(' ') };
  });

  // ---- Dynamic registry management (v1.3) --------------------------------
  ipcMain.handle('mcp:list-servers', async () => {
    const out = [];
    for (const entry of registry()) {
      const child = processes.get(entry.id);
      let toolCount: number | null = null;
      try {
        if (child && child.stdin && !child.killed) {
          const res = await request<{ tools?: MCPToolInfo[] }>(entry.id, 'tools/list', {}, 6000);
          toolCount = (res.tools || []).length;
        }
      } catch { toolCount = null; }
      out.push({
        id: entry.id, name: entry.name, builtin: entry.builtin, enabled: entry.enabled,
        command: entry.command, args: entry.args, cwd: entry.cwd || null,
        running: !!(child && child.stdin && !child.killed), toolCount,
      });
    }
    return out;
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
    return { ok: true, id, enabled: enabled !== false };
  });

  // Aggregated tools/list across all ENABLED servers (spawn-on-demand, cached).
  ipcMain.handle('mcp:all-tools', async () => {
    const now = Date.now();
    if (allToolsCache && now - allToolsCacheAt < 15000) return allToolsCache;
    const catalog: Array<{ server: string; name: string; description?: string }> = [];
    const errors: string[] = [];
    for (const entry of registry().filter((r) => r.enabled)) {
      try {
        const res = await request<{ tools?: MCPToolInfo[] }>(entry.id, 'tools/list', {}, 10000);
        for (const t of res.tools || []) catalog.push({ server: entry.id, name: t.name, description: t.description });
      } catch (err) {
        errors.push(entry.id + ': ' + (err instanceof Error ? err.message : String(err)));
      }
    }
    if (!catalog.length && errors.length) throw new Error('No MCP tools available — ' + errors.slice(0, 3).join(' | '));
    allToolsCache = catalog;
    allToolsCacheAt = now;
    return catalog;
  });
}
