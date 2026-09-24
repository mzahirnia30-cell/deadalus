// tokenAccounting — every LLM call is metered. Per-run totals land in the
// runs table; the rolling ledger powers the Data tab and the "consumption"
// number shown next to each answer.
'use strict';
import { dbOp, type TokenSummary } from './dbClient';

export interface RunMeter { runId: string | null; tokensIn: number; tokensOut: number; llmCalls: number }

export function newMeter(): RunMeter {
  return { runId: null, tokensIn: 0, tokensOut: 0, llmCalls: 0 };
}

export function meterCall(m: RunMeter, tokensIn: number, tokensOut: number): void {
  m.tokensIn += Math.max(0, tokensIn | 0);
  m.tokensOut += Math.max(0, tokensOut | 0);
  m.llmCalls += 1;
}

export async function flushRun(m: RunMeter, meta: { provider?: string; model?: string; status?: string; steps?: number; idealGap?: number; oughtGap?: number }): Promise<void> {
  const ops: Array<Promise<unknown>> = [];
  if (m.runId) {
    ops.push(dbOp('run/finish', {
      runId: m.runId, status: meta.status || 'done', steps: meta.steps || 0,
      tokensIn: m.tokensIn, tokensOut: m.tokensOut,
      idealGap: meta.idealGap, oughtGap: meta.oughtGap,
    }));
    ops.push(dbOp('token/log', {
      runId: m.runId, provider: meta.provider, model: meta.model,
      tokensIn: m.tokensIn, tokensOut: m.tokensOut,
    }));
  }
  await Promise.all(ops).catch(() => undefined);
}

export async function ledgerSummary(): Promise<TokenSummary | null> {
  try { return await dbOp<TokenSummary>('token/summary'); } catch { return null; }
}

/** Estimate tokens from text (~4 chars/token, fine for fa+en). */
export function estTokens(s: string): number {
  return Math.ceil((s || '').length / 4);
}
