// Cognitive Engine — wires the token‑budget, deduplication, context‑cache and
// trace‑event services into the chat flow.  All types come from
// `cognitiveTypes.ts` and the concrete classes from `tokenEngine.ts` so there
// is no extra runtime dependency.

import type {
  ChatMessage,
  CognitiveMessage,
  ContextBudget,
  ContextSnapshot,
  ContextSource,
  TokenLedgerEntry,
  RouteDecision,
  HumanDecisionRequest,
  TraceEvent,
  MemoryItem,
  Experience,
  FeedbackRule,
  KnowledgeNode,
  KnowledgeEdge,
  Skill,
  AgentRecord,
} from './cognitiveTypes';
import {
  DeduplicationEngine,
  ContextCache,
  TokenBudgetManager,
  TokenAccounting,
  PromptCompiler,
  estimateTokens,
} from './tokenEngine';

function uid(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

function compact(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// 1️⃣ Prompt compiler – compacts the conversation into the minimal set of
//    CognitiveMessage objects the rest of the engine expects.
// ---------------------------------------------------------------------------

export function compilePrompt(
  messages: ChatMessage[],
  systemPrompt: string,
  workspaceContext?: string
): { systemPrompt: string; messages: CognitiveMessage[]; sources: ContextSource[] } {    const cogMessages: CognitiveMessage[] = messages.map((m) => {
      const role: 'system' | 'user' | 'assistant' = m.role as any;
      const content = typeof m.content === 'string' ? m.content : '';
      return {
        id: uid('msg'),
        role,
        content,
        at: new Date().toISOString(),
      };
    });

  const sources: ContextSource[] = [];
  if (workspaceContext) {
    sources.push({
      id: uid('ws'),
      type: 'workspace',
      label: 'granted folders + attached files',
      content: workspaceContext,
      at: new Date().toISOString(),
    });
  }
  // system prompt is not a source but we keep it separate
  return { systemPrompt, messages: cogMessages, sources };
}

// ---------------------------------------------------------------------------
// 2️⃣ Context‑engine – budget check + trim + cache guard
// ---------------------------------------------------------------------------

export interface ContextEngineResult {
  messages: CognitiveMessage[];
  dropped: number;
  tokens: number;
  cacheHit: boolean;
}

export function contextEngine(
  budget: ContextBudget,
  messages: CognitiveMessage[],
  systemTokens: number,
  cache: ContextCache,
  runId: string,
  prevSnapshot?: ContextSnapshot
): ContextEngineResult {
  const compiler = new PromptCompiler();
  const compiled = compiler.compile({
    runId,
    systemPrompt: `system-tokens:${systemTokens}`,
    messages,
    sources: [],
    memories: prevSnapshot?.memory || [],
    skills: prevSnapshot?.skills || [],
    graph: prevSnapshot?.graphSummary || [],
    budget,
  });
  return {
    messages: compiled.messages,
    dropped: compiled.snapshot.droppedMessages,
    tokens: compiled.snapshot.tokenEstimate,
    cacheHit: compiled.snapshot.cacheHit,
  };
}

// ---------------------------------------------------------------------------
// 3️⃣ Token accounting – record usage after a run finishes
// ---------------------------------------------------------------------------

export function recordTokenUsage(
  accounting: TokenAccounting,
  runId: string,
  phase: TokenLedgerEntry['phase'],
  category: string,
  tokens: number
): TokenLedgerEntry {
  return accounting.record(runId, phase, category, tokens);
}

// ---------------------------------------------------------------------------
// 4️⃣ Trace event emission – honest, provider‑agnostic logging
// ---------------------------------------------------------------------------

export type TraceListener = (event: TraceEvent) => void;

export class TraceHub {
  private listeners: TraceListener[] = [];

  subscribe(cb: TraceListener): () => void {
    this.listeners.push(cb);
    return () => { const i = this.listeners.indexOf(cb); if (i > -1) this.listeners.splice(i, 1); };
  }

  emit(event: Omit<TraceEvent, 'at'>): void {
    const ts = new Date().toISOString();
    const full: TraceEvent = { ...event, at: ts };
    for (const cb of this.listeners) try { cb(full); } catch { /* best‑effort */ }
  }

  clear(): void { this.listeners = []; }
}

// Singleton trace hub – renderer can subscribe (e.g. UI trace panel)
export const trace = new TraceHub();

// Convenient fire‑and‑forget helpers
export function traceContext(runId: string, label: string, detail?: Record<string, unknown>) {
  trace.emit({ id: uid('ev'), runId, type: 'context', actor: 'cognitiveEngine', summary: label, detail });
}
export function traceRoute(runId: string, decision: RouteDecision) {
  trace.emit({ id: uid('ev'), runId, type: 'route', actor: 'cognitiveEngine', summary: 'routing decision', detail: { decision } });
}
export function traceToken(runId: string, phase: TokenLedgerEntry['phase'], tokens: number) {
  trace.emit({ id: uid('ev'), runId, type: 'token', actor: 'cognitiveEngine', summary: `phase ${phase} usage`, detail: { tokens } });
}
export function traceMemory(runId: string, tier: MemoryItem['tier'], action: 'add' | 'remove', title: string) {
  trace.emit({ id: uid('ev'), runId, type: 'memory', actor: 'cognitiveEngine', summary: `${tier}/${action}`, detail: { title } });
}
export function traceSkill(runId: string, skill: Skill, action: 'add' | 'use') {
  trace.emit({ id: uid('ev'), runId, type: 'skill', actor: 'cognitiveEngine', summary: `${action} skill`, detail: { skillId: skill.id } });
}
export function traceKnowledge(runId: string, node: KnowledgeNode, edge?: KnowledgeEdge) {
  trace.emit({ id: uid('ev'), runId, type: 'knowledge', actor: 'cognitiveEngine', summary: edge ? 'edge' : 'node', detail: { node, edge } });
}
export function traceExperience(runId: string, exp: Experience) {
  trace.emit({ id: uid('ev'), runId, type: 'learning', actor: 'cognitiveEngine', summary: `${exp.outcome} experience`, detail: { goal: exp.goal } });
}
export function traceFeedbackRule(runId: string, rule: FeedbackRule) {
  trace.emit({ id: uid('ev'), runId, type: 'learning', actor: 'cognitiveEngine', summary: `rule ${rule.id}`, detail: { trigger: rule.trigger } });
}
export function traceHumanDecision(runId: string, req: HumanDecisionRequest) {
  trace.emit({ id: uid('ev'), runId, type: 'decision', actor: 'cognitiveEngine', summary: `human decision ${req.status}`, detail: { action: req.action } });
}
export function traceRisk(runId: string, risk: number, confidence: number) {
  trace.emit({ id: uid('ev'), runId, type: 'risk', actor: 'cognitiveEngine', summary: `risk=${risk} confidence=${confidence}` });
}
export function traceSelfElevation(runId: string, from: string, to: string) {
  trace.emit({ id: uid('ev'), runId, type: 'learning', actor: 'cognitiveEngine', summary: 'self‑elevation', detail: { from, to } });
}
export function traceModelRouter(runId: string, selected: string, alternatives: string[]) {
  trace.emit({ id: uid('ev'), runId, type: 'model', actor: 'cognitiveEngine', summary: 'model router', detail: { selected, alternatives } });
}

// ---------------------------------------------------------------------------
// 5️⃣ Human‑decision gateway – a hook that can be swapped for a real UI
//    confirmation later.  For now it just logs and resolves "approved" so
//    the chat loop never dead‑locks in the browser preview.
// ---------------------------------------------------------------------------

export async function humanDecisionGateway(
  req: HumanDecisionRequest,
  traceHub?: typeof trace
): Promise<'approved' | 'rejected'> {
  // Emit a trace event so the UI (if present) can listen and flip the result.
  traceHub?.emit({ id: uid('ev'), runId: req.runId, type: 'decision', actor: 'humanDecisionGateway', summary: `gateway ${req.action}`, detail: { risk: req.risk, confidence: req.confidence } });
  // Browser‑preview / no‑UI path: approve by default; in the Electron app a
  // React component can replace this function via the trace hub or by
  // overriding the store’s `humanDecision` hook.
  return 'approved';
}

// ---------------------------------------------------------------------------
// 6️⃣ Model router – simple budget‑aware selector that picks the cheapest
//    model that can fit the estimated prompt tokens.
// ---------------------------------------------------------------------------

export function modelRouter(
  budget: ContextBudget,
  estimatedPromptTokens: number,
  candidates: { id: string; contextLength: number; costPerMillion?: number; latencyMs?: number }[]
): { selected: string; alternatives: string[] } {
  const available = Math.max(0, budget.limit - budget.reserve);
  const feasible = candidates.filter((c) => c.contextLength >= Math.max(0, estimatedPromptTokens) && c.contextLength >= available);
  if (!feasible.length) {
    // Fall back to the first candidate even if it exceeds budget – the LLM will
    // truncate or error out, which is honest.
    return { selected: candidates[0]?.id || 'default', alternatives: candidates.map((c) => c.id) };
  }
  // Pick the one with smallest latency; costPerMillion could be used for a
  // separate “cheapest” router – kept simple for v1.
  feasible.sort((a, b) => (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity));
  const selected = feasible[0].id;
  const alternatives = feasible.slice(1).map((c) => c.id);
  return { selected, alternatives };
}