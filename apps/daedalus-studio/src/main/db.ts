// db — the agent's durable database.
//
// DRIVER: sql.js (SQLite compiled to WebAssembly) — deliberately NOT a native
// addon. A native SQLite binary is the one failure this project cannot survive:
// an ABI-mismatched .node file aborts the process inside the constructor, and no
// try/catch, dialog or log can observe that. Measured on the shipped build: the
// old better-sqlite3 driver loaded its JS, then `new Database(':memory:')`
// killed the whole app before any window existed. Pure WASM cannot do that.
//
// PERSISTENCE: sql.js keeps the database in memory, so every mutation marks the
// file dirty and a debounced flush writes `agent.db.tmp` then renames it over
// `agent.db` (atomic on Windows and POSIX). A corrupt file is quarantined, never
// deleted silently.
//
// SURFACE: the renderer only ever sees the `db:*` IPC ops below; the renderer and
// the cognition modules are unchanged by the driver swap.
'use strict';
import { app, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { AGENT_DB_SCHEMA, AGENT_DB_TABLES } from './dbSchema';

// sql.js ships as ESM+CJS; require() keeps this file CommonJS-safe at runtime.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const initSqlJs: typeof import('sql.js').default = require('sql.js');

type SqlDatabase = import('sql.js').Database;

let SQL: import('sql.js').SqlJsStatic | null = null;
let db: SqlDatabase | null = null;
let initPromise: Promise<SqlDatabase> | null = null;
let driverError: string | null = null;
let quarantined: string | null = null;

let dirty = false;
let flushTimer: NodeJS.Timeout | null = null;

const FLUSH_DEBOUNCE_MS = 200;

function dataDir(): string {
  return path.join(app.getPath('userData'), 'daedalus');
}

function dataFile(): string {
  return path.join(dataDir(), 'agent.db');
}

/** Resolve the WASM binary next to the JS entry — works unpacked AND in asar. */
function wasmPath(): string {
  const entry = require.resolve('sql.js'); // …/node_modules/sql.js/dist/sql-wasm.js
  return path.join(path.dirname(entry), 'sql-wasm.wasm');
}

async function loadDriver(): Promise<import('sql.js').SqlJsStatic> {
  if (SQL) return SQL;
  const wasmBinary = fs.readFileSync(wasmPath());
  SQL = await initSqlJs({ wasmBinary });
  return SQL;
}

/** A file we cannot parse is moved aside with a timestamp — never deleted. */
function quarantine(file: string): string | null {
  try {
    if (!fs.existsSync(file)) return null;
    const target = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(file, target);
    quarantined = target;
    console.error('[db] unreadable database quarantined at', target);
    return target;
  } catch (err) {
    console.error('[db] could not quarantine database:', err);
    return null;
  }
}

async function open(): Promise<SqlDatabase> {
  const file = dataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const SQLjs = await loadDriver();

  let bytes: Uint8Array | undefined;
  if (fs.existsSync(file)) {
    try {
      bytes = new Uint8Array(fs.readFileSync(file));
    } catch (err) {
      driverError = 'could not read agent.db: ' + (err instanceof Error ? err.message : String(err));
      bytes = undefined;
    }
  }

  // A bogus file can fail either in the constructor or on the first statement
  // (sql.js defers some parsing to query time), so both steps belong inside the
  // same attempt: the pair is what has to succeed for an existing file to count
  // as usable.
  const attempt = (data?: Uint8Array): SqlDatabase => {
    const database = new SQLjs.Database(data);
    database.exec(AGENT_DB_SCHEMA);
    return database;
  };

  try {
    return attempt(bytes);
  } catch (err) {
    if (!bytes) {
      // Nothing to fall back to: the driver or the schema is broken.
      driverError = 'schema failed: ' + (err instanceof Error ? err.message : String(err));
      throw err;
    }
    // An unreadable database must never block the app: keep the old file for
    // inspection, start from a clean one, and keep working.
    quarantine(file);
    driverError = null;
    return attempt(undefined);
  }
}

/** Idempotent, async, and never throws before the caller asks for data. */
export function initDb(): Promise<SqlDatabase> {
  if (db) return Promise.resolve(db);
  if (initPromise) return initPromise;
  initPromise = open()
    .then((database) => {
      db = database;
      driverError = null;
      return database;
    })
    .catch((err) => {
      driverError = err instanceof Error ? err.message : String(err);
      initPromise = null;
      console.error('[db] init failed:', driverError);
      throw err;
    });
  return initPromise;
}

function mustDb(): SqlDatabase {
  if (!db) throw new Error('database not initialised');
  return db;
}

function markDirty(): void {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushDb();
  }, FLUSH_DEBOUNCE_MS);
}

/** Write the in-memory database to disk atomically. Safe to call any time. */
export function flushDb(): { ok: boolean; bytes?: number; error?: string } {
  if (!db || !dirty) return { ok: true };
  try {
    const bytes = db.export();
    const file = dataFile();
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(bytes));
    fs.renameSync(tmp, file); // atomic replace
    dirty = false;
    return { ok: true, bytes: bytes.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// --- thin SQL helpers (sql.js is synchronous once initialised) --------------
const norm = (params: unknown[]): unknown[] => params.map((p) => (p === undefined ? null : p));

function all(sql: string, params: unknown[] = []): Record<string, unknown>[] {
  const d = mustDb();
  const stmt = d.prepare(sql);
  try {
    stmt.bind(norm(params) as never);
    const out: Record<string, unknown>[] = [];
    while (stmt.step()) out.push(stmt.getAsObject() as Record<string, unknown>);
    return out;
  } finally {
    stmt.free();
  }
}

function exec(sql: string, params: unknown[] = []): void {
  mustDb().run(sql, norm(params) as never);
  markDirty();
}

function first(sql: string, params: unknown[] = []): Record<string, unknown> | undefined {
  return all(sql, params)[0];
}

export interface DbHealth {
  ok: boolean;
  driver: boolean;
  driverError?: string | null;
  path?: string;
  tables?: number;
  runs?: number;
  bytes?: number;
  quarantined?: string | null;
}

/** Health probe used by the Data tab, /doctor and the startup log. */
export async function dbHealth(): Promise<DbHealth> {
  try {
    const database = await initDb();
    const t = first(
      `SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name IN (${AGENT_DB_TABLES.map(() => '?').join(',')})`,
      [...AGENT_DB_TABLES]
    );
    const runs = first('SELECT COUNT(*) AS c FROM runs');
    const file = dataFile();
    return {
      ok: true,
      driver: true,
      driverError,
      path: file,
      tables: Number(t?.c ?? 0),
      runs: Number(runs?.c ?? 0),
      bytes: fs.existsSync(file) ? fs.statSync(file).size : 0,
      quarantined,
    };
  } catch (err) {
    return { ok: false, driver: false, driverError: driverError || String(err) };
  }
}

/** Execute a single named operation coming over IPC. Whitelisted only. */
function handle(op: string, payload: any): unknown {
  switch (op) {
    case 'run/start': {
      const id = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      exec('INSERT INTO runs (id, started_at, task, provider, model) VALUES (?,?,?,?,?)',
        [id, Date.now(), String(payload.task || ''), payload.provider || null, payload.model || null]);
      return { id };
    }
    case 'run/finish': {
      exec('UPDATE runs SET finished_at=?, status=?, steps=COALESCE(steps,0)+?, tokens_in=tokens_in+?, tokens_out=tokens_out+?, ideal_gap=?, ought_gap=? WHERE id=?',
        [Date.now(), String(payload.status || 'done'), payload.steps | 0, payload.tokensIn | 0, payload.tokensOut | 0,
          payload.idealGap ?? null, payload.oughtGap ?? null, String(payload.runId)]);
      return { ok: true };
    }
    case 'run/list':
      return all('SELECT * FROM runs ORDER BY started_at DESC LIMIT ?', [Math.min(200, payload.limit | 0 || 50)]);
    case 'tool/log': {
      exec('INSERT INTO tool_results (run_id, tool, args_json, ok, ms, result_hash, result_summary, created_at) VALUES (?,?,?,?,?,?,?,?)',
        [String(payload.runId), String(payload.tool), JSON.stringify(payload.args || {}).slice(0, 2000),
          payload.ok ? 1 : 0, payload.ms | 0, payload.resultHash || null, String(payload.resultSummary || '').slice(0, 2000), Date.now()]);
      return { ok: true };
    }
    case 'tool/list':
      return all('SELECT tool, COUNT(*) n, SUM(ok) ok, AVG(ms) avg_ms FROM tool_results GROUP BY tool ORDER BY n DESC LIMIT ?',
        [Math.min(100, payload.limit | 0 || 20)]);
    case 'decision/add': {
      const id = `dec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      exec('INSERT INTO decisions (id, run_id, ts, question, chosen, alternatives, reason, reversible) VALUES (?,?,?,?,?,?,?,?)',
        [id, payload.runId || null, Date.now(), String(payload.question).slice(0, 500), String(payload.chosen).slice(0, 500),
          JSON.stringify(payload.alternatives || []), String(payload.reason || '').slice(0, 500), payload.reversible === false ? 0 : 1]);
      return { id };
    }
    case 'decision/list':
      return all('SELECT * FROM decisions ORDER BY ts DESC LIMIT ?', [Math.min(200, payload.limit | 0 || 50)]);
    case 'lesson/upsert': {
      const rule = String(payload.rule || '').trim();
      if (!rule) return { ok: false };
      exec(`INSERT INTO lessons (rule, weight, source, hits, created_at) VALUES (?, ?, ?, 1, ?)
            ON CONFLICT(rule) DO UPDATE SET weight = MIN(3.0, weight + 0.2), hits = hits + 1, last_hit = ?`,
        [rule, Math.max(0.2, Math.min(3, payload.weight ?? 1)), String(payload.source || 'feedback'), Date.now(), Date.now()]);
      return first('SELECT * FROM lessons WHERE rule = ?', [rule]);
    }
    case 'lesson/list':
      return all('SELECT * FROM lessons ORDER BY weight DESC LIMIT ?', [Math.min(200, payload.limit | 0 || 50)]);
    case 'fact/add':
      exec('INSERT OR IGNORE INTO facts (subject, predicate, object) VALUES (?,?,?)',
        [String(payload.subject).slice(0, 200), String(payload.predicate).slice(0, 100), String(payload.object).slice(0, 500)]);
      return { ok: true };
    case 'fact/list':
      return all('SELECT * FROM facts WHERE subject = ? LIMIT ?', [String(payload.subject || ''), 100]);
    case 'edge/add':
      exec('INSERT OR IGNORE INTO graph_edges (from_node, to_node, relation, weight) VALUES (?,?,?,?)',
        [String(payload.from).slice(0, 200), String(payload.to).slice(0, 200), String(payload.relation || 'related').slice(0, 100), payload.weight ?? 1]);
      return { ok: true };
    case 'edge/neighbors':
      return all(`SELECT to_node AS node, relation, weight FROM graph_edges WHERE from_node = ?
                  UNION ALL SELECT from_node, relation, weight FROM graph_edges WHERE to_node = ? LIMIT 100`,
        [String(payload.node || ''), String(payload.node || '')]);
    case 'token/log':
      exec('INSERT INTO token_ledger (ts, run_id, provider, model, tokens_in, tokens_out) VALUES (?,?,?,?,?,?)',
        [Date.now(), payload.runId || null, payload.provider || null, payload.model || null, payload.tokensIn | 0, payload.tokensOut | 0]);
      return { ok: true };
    case 'token/summary': {
      const dayAgo = Date.now() - 24 * 3600 * 1000;
      const r = first(`SELECT COUNT(*) runs, COALESCE(SUM(tokens_in),0) tin, COALESCE(SUM(tokens_out),0) tout
                       FROM token_ledger WHERE ts > ?`, [dayAgo]);
      const allTime = first('SELECT COALESCE(SUM(tokens_in),0) tin, COALESCE(SUM(tokens_out),0) tout FROM token_ledger');
      return { last24h: r, allTime };
    }
    case 'skill/record': {
      exec(`INSERT INTO skills_stats (skill, uses, wins, losses, last_used) VALUES (?,1,?,0,?)
            ON CONFLICT(skill) DO UPDATE SET uses = uses + 1, wins = wins + ?, losses = losses + ?, last_used = ?`,
        [String(payload.skill).slice(0, 200), payload.win ? 1 : 0, Date.now(), payload.win ? 1 : 0, payload.win ? 0 : 1, Date.now()]);
      return { ok: true };
    }
    case 'skill/list':
      return all('SELECT * FROM skills_stats ORDER BY uses DESC LIMIT 100');
    case 'self_eval/add':
      exec('INSERT INTO self_evals (run_id, ts, ideal_gap, ought_gap, top_shortfall, action) VALUES (?,?,?,?,?,?)',
        [payload.runId || null, Date.now(), payload.idealGap ?? 0, payload.oughtGap ?? 0,
          String(payload.topShortfall || '').slice(0, 300), String(payload.action || '').slice(0, 300)]);
      return { ok: true };
    case 'self_eval/list':
      return all('SELECT * FROM self_evals ORDER BY ts DESC LIMIT ?', [Math.min(100, payload.limit | 0 || 30)]);
    default:
      throw new Error(`Unknown db op: ${op}`);
  }
}

export function registerDbIpc(): void {
  ipcMain.handle('db:op', async (_e, op: string, payload: unknown) => {
    try {
      await initDb();
      return { ok: true, data: handle(op, (payload || {}) as Record<string, unknown>) };
    } catch (err: any) {
      return { ok: false, error: String(err?.message || err) };
    }
  });

  ipcMain.handle('db:health', () => dbHealth());
  ipcMain.handle('db:flush', () => flushDb());
}
