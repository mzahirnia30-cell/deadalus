// dbSchema — the agent database schema, kept in its own module with NO imports
// (no electron, no driver) so the test suite can apply the exact shipped schema
// to an in-memory SQLite and assert its semantics. If this drifts from what
// db.ts runs, the db tests fail.
'use strict';

export const AGENT_DB_SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, finished_at INTEGER,
  task TEXT NOT NULL, provider TEXT, model TEXT,
  status TEXT NOT NULL DEFAULT 'running',   -- running|done|error|stopped
  steps INTEGER NOT NULL DEFAULT 0, tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0, ideal_gap REAL, ought_gap REAL
);
CREATE TABLE IF NOT EXISTS tool_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL, tool TEXT NOT NULL,
  args_json TEXT, ok INTEGER NOT NULL, ms INTEGER, result_hash TEXT,
  result_summary TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tr_run ON tool_results(run_id);
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY, run_id TEXT, ts INTEGER NOT NULL,
  question TEXT NOT NULL, chosen TEXT NOT NULL, alternatives TEXT,
  reason TEXT, reversible INTEGER NOT NULL DEFAULT 1, outcome TEXT
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT, rule TEXT NOT NULL UNIQUE,
  weight REAL NOT NULL DEFAULT 1.0, source TEXT NOT NULL DEFAULT 'feedback',
  hits INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  last_hit INTEGER
);
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL,
  predicate TEXT NOT NULL, object TEXT NOT NULL,
  UNIQUE(subject, predicate, object)
);
CREATE INDEX IF NOT EXISTS idx_fact_s ON facts(subject);
CREATE TABLE IF NOT EXISTS graph_edges (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_node TEXT NOT NULL,
  to_node TEXT NOT NULL, relation TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1.0,
  UNIQUE(from_node, to_node, relation)
);
CREATE INDEX IF NOT EXISTS idx_ge_from ON graph_edges(from_node);
CREATE TABLE IF NOT EXISTS token_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, run_id TEXT,
  provider TEXT, model TEXT, tokens_in INTEGER NOT NULL, tokens_out INTEGER NOT NULL,
  cost_usd REAL
);
CREATE INDEX IF NOT EXISTS idx_tl_ts ON token_ledger(ts);
CREATE TABLE IF NOT EXISTS skills_stats (
  skill TEXT PRIMARY KEY, uses INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
  last_used INTEGER
);
CREATE TABLE IF NOT EXISTS self_evals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, ts INTEGER NOT NULL,
  ideal_gap REAL NOT NULL, ought_gap REAL NOT NULL,
  top_shortfall TEXT, action TEXT
);
`;

/** Tables the Data tab reports on; used by the health probe and the tests. */
export const AGENT_DB_TABLES = [
  'runs', 'tool_results', 'decisions', 'lessons', 'facts',
  'graph_edges', 'token_ledger', 'skills_stats', 'self_evals',
] as const;
