// confidenceRisk — mirrors cognition/confidence/calibration.py (the Python
// kernel): gradual evidence-driven adjustment (+3 success, −8 failure), a 95%
// ceiling (never certain), and risk scoring for intended actions.
'use strict';

const SUCCESS_DELTA = 3;
const FAILURE_DELTA = -8;
const MAX_CONFIDENCE = 95;

const conf = new Map<string, number>();

export function confidenceOf(subject: string): number {
  return conf.get(subject) ?? 50;
}

export type Outcome = 'success' | 'failure' | 'partial';

export function calibrate(subject: string, outcome: Outcome): number {
  const prev = confidenceOf(subject);
  const delta = outcome === 'success' ? SUCCESS_DELTA : outcome === 'failure' ? FAILURE_DELTA : 0;
  const next = Math.max(5, Math.min(MAX_CONFIDENCE, prev + delta));
  conf.set(subject, next);
  return next;
}

export interface RiskAssessment { score: number; level: 'low' | 'medium' | 'high'; reasons: string[] }

/** Composite risk for a proposed action, given current confidence. */
export function assessRisk(tool: string, confidence: number, reversible: boolean, permissionGateOff: boolean): RiskAssessment {
  const reasons: string[] = [];
  let score = 0;
  if (confidence < 35) { score += 30; reasons.push(`اطمینان پایین (${confidence}٪)`); }
  if (!reversible) { score += 40; reasons.push('عمل بازگشت‌ناپذیر'); }
  if (permissionGateOff) { score += 25; reasons.push('سوئیچ مجوز خاموش است'); }
  if (/delete|push|publish|execute|drop/i.test(tool)) { score += 20; reasons.push('ابزار با اثر بیرونی'); }
  const level = score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  return { score: Math.min(100, score), level, reasons };
}
