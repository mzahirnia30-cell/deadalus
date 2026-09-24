// dbClient — thin typed wrapper over window.electronAPI.dbOp.
// All renderer-side cognition modules go through this; failures surface as
// thrown errors (never silently swallowed — honesty rule).
'use strict';

export async function dbOp<T = unknown>(op: string, payload?: unknown): Promise<T> {
  const res = await window.electronAPI.dbOp(op, payload);
  if (!res || !res.ok) throw new Error(`db:${op} failed: ${res?.error || 'no response'}`);
  return res.data as T;
}

// ---- Row types shared across cognition modules ----

export interface RunRow {
  id: string; started_at: number; finished_at: number | null;
  task: string; provider: string | null; model: string | null;
  status: 'running' | 'done' | 'error' | 'stopped';
  steps: number; tokens_in: number; tokens_out: number;
  ideal_gap: number | null; ought_gap: number | null;
}
export interface ToolRow { tool: string; n: number; ok: number; avg_ms: number }
export interface DecisionRow {
  id: string; run_id: string | null; ts: number; question: string;
  chosen: string; alternatives: string; reason: string | null;
  reversible: number; outcome: string | null;
}
export interface LessonRow { id: number; rule: string; weight: number; source: string; hits: number; created_at: number; last_hit: number | null }
export interface TokenSummary { last24h: { runs: number; tin: number; tout: number }; allTime: { tin: number; tout: number } }
export interface SelfEvalRow { id: number; run_id: string | null; ts: number; ideal_gap: number; ought_gap: number; top_shortfall: string; action: string }
