// decisionGateway — the human decision gateway. Irreversible / destructive /
// high-blast-radius actions never run silently: the loop pauses, a decision
// card is shown, and execution only continues on explicit approval.
'use strict';

export type RiskLevel = 'low' | 'medium' | 'high';

export interface DecisionRequest {
  question: string;
  chosen: string;
  alternatives: string[];
  reason: string;
  risk: RiskLevel;
  reversible: boolean;
}

export interface DecisionOutcome extends DecisionRequest {
  approved: boolean;
  decidedBy: 'user' | 'policy';
  ts: number;
}

/** Classify an intended action (used before execution). */
export function classifyRisk(tool: string, args: Record<string, unknown>): { risk: RiskLevel; reversible: boolean } {
  const t = tool.toLowerCase();
  if (t === 'run_command') {
    const cmd = String(args.command || '');
    const destructive = /(rm\s+-rf|del\s+\/|format|rmdir\s+\/s|git\s+push|npm\s+publish|drop\s+table)/i.test(cmd);
    return { risk: destructive ? 'high' : 'medium', reversible: !destructive };
  }
  if (t === 'fs_write') return { risk: 'medium', reversible: true };
  if (t.startsWith('revit_') || t === 'design_execute') return { risk: 'medium', reversible: true };
  if (t === 'fs_delete') return { risk: 'high', reversible: false };
  if (t.startsWith('web_') || t === 'fs_read' || t === 'fs_list' || t.startsWith('archdaily')) return { risk: 'low', reversible: true };
  return { risk: 'low', reversible: true };
}

/** Does this request require a human before proceeding? */
export function requiresHuman(d: DecisionRequest): boolean {
  if (!d.reversible) return true;
  if (d.risk === 'high') return true;
  if (d.risk === 'medium' && /تعداد زیاد|bulk|all files|همهٔ فایل/i.test(d.question)) return true;
  return false;
}

/** Record the outcome (the caller persists it via decision trace). */
export function settle(req: DecisionRequest, approved: boolean, decidedBy: 'user' | 'policy'): DecisionOutcome {
  return { ...req, approved, decidedBy, ts: Date.now() };
}
