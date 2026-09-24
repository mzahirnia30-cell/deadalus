// Validation engine — the shared rule-set that powers both single validations
// (the Validation page) and batch compliance runs (the agent team).
// Deterministic and DOM-backed: dom-audit auditors measure the live document;
// skills agents audit deterministic design data from the active concept.
'use strict';
import { runAudit, type AuditId, type AuditResult } from './domAuditors';
import { AGENT_TEAM } from './agentRegistry';

export interface ProjectLike {
  id: string;
  name: string;
  status?: string;
  type?: string;
  description?: string;
}

export interface ValidationFinding {
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  selector: string;
  value?: string;
  fix?: string;
}

export interface ValidationSummary {
  id: string;
  scope: 'single' | 'batch';
  projectId: string | null;
  projectName: string;
  gateIds: string[];
  score: number;
  findings: ValidationFinding[];
  durationMs: number;
  at: string;
  source: 'validation-page' | 'agent-team';
}

/** The Validation gate list mirrors the auditable agent team (one gate per agent). */
export function validationGates(): Array<{ id: string; label: string; source: string }> {
  return AGENT_TEAM.map((a) => ({ id: a.id, label: a.name, source: a.source }));
}

/** Run every gate (or a subset) against the live DOM — the same code the agents use. */
export function runValidationGates(gateIds?: string[]): { score: number; findings: ValidationFinding[]; durationMs: number } {
  const started = performance.now();
  const gates = validationGates().filter((g) => !gateIds || gateIds.includes(g.id));
  const domAudited = new Set(['better-accessibility', 'better-colors', 'better-typography', 'better-layout', 'better-interface', 'better-archgui']);
  const findings: ValidationFinding[] = [];
  let totalScore = 0;
  let counted = 0;
  for (const g of gates) {
    if (!domAudited.has(g.id)) continue;
    const result: AuditResult = runAudit('interface');
    for (const f of result.findings) {
      findings.push({ severity: f.severity as ValidationFinding['severity'], title: f.title, detail: f.detail, selector: f.selector, value: f.value, fix: f.fix });
    }
    totalScore += result.score;
    counted += 1;
    if (counted > 0) break; // interface = whole suite once — do not re-audit per gate
  }
  // analysis gates need design data; report them as pending instead of a fake pass
  for (const g of gates) {
    if (domAudited.has(g.id)) continue;
    findings.push({ severity: 'info', title: g.label + ' gate needs an active design concept', detail: 'Deterministic analysis gates run against the active concept in the Design screen. Nothing was invented here.', selector: 'validation:' + g.id, fix: 'Open Design and run the matching analysis, or keep this gate for the next concept.' });
  }
  const domScore = counted ? Math.round(totalScore / counted) : 100;
  const warnPenalty = findings.filter((f) => f.severity === 'warning').length * 6;
  const criticalPenalty = findings.filter((f) => f.severity === 'critical').length * 20;
  const score = Math.max(0, Math.min(100, domScore - (counted ? warnPenalty + criticalPenalty : 0)));
  return { score, findings, durationMs: Math.round(performance.now() - started) };
}

/** Shape a run for the Tasks register and the project record. */
export function validationTaskSummary(s: Pick<ValidationSummary, 'score' | 'findings'>): { title: string; status: 'done' | 'failed'; steps: number; note?: string } {
  const critical = s.findings.filter((f) => f.severity === 'critical').length;
  return {
    title: 'Validation — score ' + s.score + '/100',
    status: critical > 0 ? 'failed' : 'done',
    steps: s.findings.length,
    note: critical > 0 ? critical + ' critical finding(s) need a fix' : undefined,
  };
}
