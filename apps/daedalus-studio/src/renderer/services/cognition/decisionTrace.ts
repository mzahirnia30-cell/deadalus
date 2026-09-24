// decisionTrace — traceability. Every consequential decision (routing, risk,
// gateway outcome) is persisted with its question, chosen option,
// alternatives, and reason — an append-only audit trail in SQLite.
'use strict';
import { dbOp, type DecisionRow } from './dbClient';
import type { RouteDecision } from './agentRouter';
import type { DecisionRequest, DecisionOutcome } from './decisionGateway';

export async function traceRoute(runId: string, input: string, d: RouteDecision): Promise<void> {
  await dbOp('decision/add', {
    runId,
    question: `route: ${input.slice(0, 120)}`,
    chosen: `${d.intent} → [${d.allowBuiltins.join(',') || '—'}]`,
    alternatives: ['design', 'analysis', 'coding', 'recall', 'smalltalk', 'task'].filter((x) => x !== d.intent),
    reason: d.reason,
    reversible: true,
  }).catch(() => undefined); // tracing must never break the loop
}

export async function traceDecision(runId: string, req: DecisionRequest, outcome: DecisionOutcome | null): Promise<void> {
  await dbOp('decision/add', {
    runId,
    question: req.question,
    chosen: outcome ? (outcome.approved ? `approved: ${req.chosen}` : 'rejected by user') : `policy-block: ${req.chosen}`,
    alternatives: req.alternatives,
    reason: req.reason,
    reversible: req.reversible,
  }).catch(() => undefined);
}

export async function listDecisions(limit = 50): Promise<DecisionRow[]> {
  return dbOp<DecisionRow[]>('decision/list', { limit });
}
