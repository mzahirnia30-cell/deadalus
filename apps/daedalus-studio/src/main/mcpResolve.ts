// mcpResolve — the pure half of the MCP client: where a server's command comes
// from, which interpreter can actually run it, and how a chain step consumes the
// previous step's output.
//
// It deliberately imports nothing from Electron so the resolution rules can be
// exercised for real in the test suite (test/mcpMesh.test.mjs bundles this file
// and runs it against a temp directory tree). The bug it locks down: the app
// handed `architecture-mcp` to `npx` (network) and the FastMCP servers to a bare
// `python` that could not import `mcp.server.fastmcp`, so a fleet of working
// local servers read as "disabled/broken" in the interface.
'use strict';

import * as fs from 'fs';
import * as path from 'path';

export interface MCPServerDef {
  command: string;
  args: string[];
  cwd?: string;
}

export interface ResolveEnv {
  /** Repo roots to look in, most specific first. */
  roots: string[];
  /** True when running from the installed build (resources snapshot fallbacks). */
  packaged: boolean;
  resourcesPath: string;
  /** The interpreter measured to import mcp.server.fastmcp (see pickPython). */
  pythonBin: string;
}

/** Absolute path of the first existing `rel` under one of `roots`. */
export function findRepoFile(roots: string[], rel: string): string | null {
  for (const root of roots) {
    if (!root) continue;
    const candidate = path.join(root, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** First existing entry of `entries` inside repo dir `dirRel`, as a node command. */
export function nodeServer(env: ResolveEnv, dirRel: string, entries: string[]): MCPServerDef | null {
  const dir = findRepoFile(env.roots, dirRel);
  if (!dir) return null;
  for (const entry of entries) {
    const file = path.join(dir, entry);
    if (fs.existsSync(file)) return { command: 'node', args: [file], cwd: dir };
  }
  return null;
}

/** A FastMCP python server: measured interpreter, absolute server path. */
export function pythonServer(env: ResolveEnv, dirRel: string, entry = 'server.py'): MCPServerDef | null {
  const dir = findRepoFile(env.roots, dirRel);
  if (!dir) return null;
  const file = path.join(dir, entry);
  if (!fs.existsSync(file)) return null;
  return { command: env.pythonBin, args: [file], cwd: dir };
}

/** Interpreter candidates, most specific first. */
export function pythonCandidates(localAppData: string, home: string): string[] {
  const out: string[] = [];
  if (localAppData) {
    out.push(path.join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'));
    out.push(path.join(localAppData, 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe'));
  }
  if (home) out.push(path.join(home, 'AppData', 'Local', 'Programs', 'Python', 'Python312', 'python.exe'));
  out.push('py', 'python3', 'python');
  return [...new Set(out)];
}

/**
 * Pick the interpreter that can import FastMCP. `probe(bin)` returns whether that
 * interpreter really has it; a bare name (`py`, `python`) is never probed blind —
 * the caller passes the same spawnSync check the app uses.
 */
export function pickPython(
  candidates: string[],
  probe: (bin: string) => boolean,
  exists: (p: string) => boolean = (p) => fs.existsSync(p),
): string {
  for (const c of candidates) {
    const absolute = c.includes('/') || c.includes('\\');
    if (absolute && !exists(c)) continue;
    if (probe(c)) return c;
  }
  for (const c of candidates) {
    if (!c.includes('/') && !c.includes('\\')) return c;
    if (exists(c)) return c;
  }
  return 'python';
}

/**
 * Every built-in that can actually run on this machine. An entry whose runtime
 * is absent is omitted rather than registered — the UI must never show a row
 * that is guaranteed dead.
 */
export function resolveFleet(env: ResolveEnv): Record<string, MCPServerDef> {
  const bim = findRepoFile(env.roots, 'daedalus-bim-studio/mcp_daedalus/server.py');
  const table: Record<string, MCPServerDef | null> = {
    // Deterministic prompt→Revit design engine (zero-dep node).
    'revit-design-mcp': nodeServer(env, 'revit-design-mcp', [path.join('src', 'index.js')])
      ?? (env.packaged ? { command: 'node', args: [path.join(env.resourcesPath, 'revit-design-mcp', 'src', 'index.js')] } : null),

    // Revit bridge (the plugin side must be running inside Revit 2026). The repo
    // copy carries node_modules, so it wins over the dependency-less snapshot.
    'revit-mcp': revitServer(env),

    // Knowledge + specs server: the repo copy runs offline; npx is the last resort.
    'architecture-mcp': nodeServer(env, 'architecture-mcp', ['mcp-stdio.js', path.join('dist', 'index.js'), 'server.js'])
      ?? { command: 'npx', args: ['-y', 'architecture-mcp'] },

    // ML systems (FastMCP) — measured interpreter, absolute server path.
    'ml-systems-mcp': pythonServer(env, 'training/ml-systems-mcp')
      ?? (env.packaged ? { command: env.pythonBin, args: [path.join(env.resourcesPath, 'ml-systems-mcp', 'server.py')] } : null),

    // The fleet the app never knew about, all verified working locally.
    '3d-gen-mcp': pythonServer(env, 'mcp-servers/3d-gen-mcp'),
    'scale-aware-mcp': pythonServer(env, 'mcp-servers/scale-aware-mcp'),
    'ue-bridge-mcp': pythonServer(env, 'mcp-servers/ue-bridge-mcp'),

    // BIM studio: registered only when its stdio entry exists.
    'daedalus-bim-studio': bim
      ? { command: env.pythonBin, args: [bim], cwd: path.dirname(path.dirname(bim)) }
      : null,

    // NOTE: mcp-navisworks is an SSE/Express server and cannot speak stdio;
    // registering it here would only produce a guaranteed dead row.

    'energyplus-mcp': pythonServer(env, 'energyplus-mcp/energyplus-mcp-server'),
    'openbim-mcp': nodeServer(env, 'openbim-mcp', [path.join('dist', 'index.js')]),
    'revit-2026-mcp': nodeServer(env, 'Revit-2026-MCP-Server', [path.join('build', 'index.js'), path.join('dist', 'index.js')]),
  };
  const out: Record<string, MCPServerDef> = {};
  for (const [id, def] of Object.entries(table)) if (def) out[id] = def;
  return out;
}

export function revitServer(env: ResolveEnv): MCPServerDef {
  // 1. A repo copy that can actually run (its node_modules is present).
  const sdk = findRepoFile(env.roots, path.join('mcp-servers-for-revit', 'server', 'node_modules', '@modelcontextprotocol', 'sdk'));
  if (sdk) {
    const dir = path.dirname(path.dirname(path.dirname(sdk))); // <server>/node_modules/@mcp/sdk
    for (const entry of ['mcp-stdio.js', 'bundle.cjs', path.join('build', 'index.js'), path.join('build', 'bundle.cjs'), 'server.js']) {
      const entryPath = path.join(dir, entry);
      if (fs.existsSync(entryPath)) return { command: 'node', args: [entryPath], cwd: dir };
    }
  }
  // 2. Packaged app: the bundled server shipped via extraResources.
  if (env.packaged) {
    const resRoot = path.join(env.resourcesPath, 'revit-mcp-server');
    for (const entry of [path.join('build', 'index.js'), 'bundle.cjs']) {
      const candidate = path.join(resRoot, entry);
      if (fs.existsSync(candidate)) return { command: 'node', args: [candidate], cwd: resRoot };
    }
  }
  // 3. A repo copy without node_modules cannot run; only then reach for npx.
  for (const root of env.roots) {
    if (!root) continue;
    const repoServer = path.join(root, 'mcp-servers-for-revit', 'server');
    for (const entry of ['mcp-stdio.js', path.join('build', 'bundle.cjs'), path.join('build', 'index.js')]) {
      const file = path.join(repoServer, entry);
      if (fs.existsSync(file)) return { command: 'node', args: [file], cwd: repoServer };
    }
  }
  return { command: 'npx', args: ['-y', 'mcp-server-for-revit'] };
}

// ---- Chain bindings -------------------------------------------------------

export type ChainExtract = 'text' | 'json' | 'lines' | 'first-line';

export interface ChainStep {
  server: string;
  tool: string;
  args?: Record<string, unknown>;
  extract?: ChainExtract;
}

export interface ChainStepResult {
  index: number;
  server: string;
  tool: string;
  ok: boolean;
  ms: number;
  text: string;
  /** Parsed body when the step asked for json (null when it was not JSON). */
  json?: unknown;
  error?: string;
}

export interface ChainContext {
  prev: ChainStepResult | null;
  steps: ChainStepResult[];
}

export function pickJsonPath(value: unknown, dotted: string): unknown {
  let cur: unknown = value;
  for (const key of dotted.split('.').filter(Boolean).map((k) => k.replace(/\[(\d+)\]/g, '.$1')).join('.').split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

function stepValue(step: ChainStepResult | null, field: string): unknown {
  if (!step) return undefined;
  if (field === 'text') return step.text;
  if (field === 'error') return step.error;
  if (field === 'server') return step.server;
  if (field === 'tool') return step.tool;
  if (field === 'json') return step.json;
  if (field.startsWith('json.')) return pickJsonPath(step.json, field.slice(5));
  return undefined;
}

/** `{{prev.text}}`, `{{prev.json.levels[0].id}}`, `{{steps[0].text}}` … */
export function resolveToken(token: string, ctx: ChainContext): unknown {
  const m = /^(prev|steps\[(\d+)\])\.([A-Za-z0-9_.\[\]]+)$/.exec(token.trim());
  if (!m) return undefined;
  const step = m[1] === 'prev' ? ctx.prev : (ctx.steps[Number(m[2])] || null);
  return stepValue(step, m[3]);
}

export function resolveBindings(value: unknown, ctx: ChainContext): unknown {
  if (typeof value === 'string') {
    const whole = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(value);
    if (whole) {
      const resolved = resolveToken(whole[1], ctx);
      return resolved === undefined ? value : resolved;
    }
    return value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, token: string) => {
      const resolved = resolveToken(token, ctx);
      if (resolved === undefined) return '';
      return typeof resolved === 'string' ? resolved : JSON.stringify(resolved);
    });
  }
  if (Array.isArray(value)) return value.map((v) => resolveBindings(v, ctx));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = resolveBindings(v, ctx);
    return out;
  }
  return value;
}

export interface ChainReport {
  ok: boolean;
  steps: ChainStepResult[];
  ms: number;
  error?: string;
}

export type ChainCaller = (server: string, tool: string, args: Record<string, unknown>) => Promise<string>;

/**
 * Run steps in order, feeding each result into the next. A failing step stops the
 * chain with the server's own message — no partial success is ever reported. The
 * transport is injected (`call`), which is what lets the suite drive it.
 */
export async function runChainSteps(
  steps: ChainStep[],
  call: ChainCaller,
  now: () => number = () => Date.now(),
): Promise<ChainReport> {
  const started = now();
  const results: ChainStepResult[] = [];
  if (!Array.isArray(steps) || !steps.length) {
    return { ok: false, steps: [], ms: 0, error: 'a chain needs at least one step' };
  }
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i] || ({} as ChainStep);
    if (!step.server || !step.tool) {
      const message = 'step ' + (i + 1) + ' needs "server" and "tool"';
      results.push({ index: i, server: step.server || '', tool: step.tool || '', ok: false, ms: 0, text: '', error: message });
      return { ok: false, steps: results, ms: now() - started, error: message };
    }
    const prev = results.length ? results[results.length - 1] : null;
    const args = resolveBindings(step.args || {}, { prev, steps: results }) as Record<string, unknown>;
    const at = now();
    try {
      const raw = await call(step.server, step.tool, args);
      const ex = extractText(raw, step.extract);
      results.push({
        index: i, server: step.server, tool: step.tool, ok: !ex.error, ms: now() - at,
        text: ex.text, json: ex.json, error: ex.error,
      });
      if (ex.error) return { ok: false, steps: results, ms: now() - started, error: step.server + '.' + step.tool + ': ' + ex.error };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ index: i, server: step.server, tool: step.tool, ok: false, ms: now() - at, text: '', error: message });
      return { ok: false, steps: results, ms: now() - started, error: message };
    }
  }
  return { ok: true, steps: results, ms: now() - started };
}

export function extractText(raw: string, how: ChainExtract | undefined, nl = String.fromCharCode(10)): { text: string; json?: unknown; error?: string } {
  if (how === 'json') {
    try {
      return { text: raw, json: JSON.parse(raw) };
    } catch {
      return { text: raw, json: null, error: 'step output was not JSON' };
    }
  }
  if (how === 'lines') return { text: raw.split(nl).map((l) => l.trim()).filter(Boolean).join(nl) };
  if (how === 'first-line') return { text: (raw.split(nl).find((l) => l.trim()) || '').trim() };
  return { text: raw };
}
