// selfElevation — the agent measures itself against its own standards and
// proposes concrete upgrades. "Elevation" is evidence-driven: a proposal
// must cite the runs/shortfalls that motivate it (no vague self-praise).
'use strict';
import { dbOp, type SelfEvalRow, type RunRow } from './dbClient';

export interface SelfEval {
  idealGap: number;        // 0..1 — distance from skill standards
  oughtGap: number;        // 0..1 — distance from duties
  topShortfall: string;
  action: string;          // the concrete next upgrade
}

interface ToolStat { tool: string; n: number; ok: number; avg_ms: number }

/** Evaluate recent runs; persist a self_eval row. */
export async function evaluate(): Promise<SelfEval> {
  const runs = await dbOp<RunRow[]>('run/list', { limit: 20 }).catch(() => [] as RunRow[]);
  const tools = await dbOp<ToolStat[]>('tool/list', { limit: 25 }).catch(() => [] as ToolStat[]);
  const recent = runs.filter((r) => r.status !== 'running');
  const errorRate = recent.length ? recent.filter((r) => r.status === 'error').length / recent.length : 0;
  const failing = tools.filter((t) => t.n >= 3 && t.ok / t.n < 0.7).sort((a, b) => a.ok / a.n - b.ok / b.n);
  const top = failing[0];
  const idealGap = Math.min(1, errorRate * 0.6 + (failing.length ? 0.15 * failing.length : 0));
  const oughtGap = recent.filter((r) => r.status === 'error' && (r.ought_gap ?? 0) > 0.5).length / Math.max(1, recent.length);
  const action = top
    ? `ابزار «${top.tool}» در ${top.n} اجرا فقط ${Math.round((top.ok / top.n) * 100)}٪ موفق — قبل از تسک بعدی، مسیر شکست آن را دیباگ کن`
    : errorRate > 0.25 ? 'نرخ خطای runs بالاست — پرامپت مسیریابی و مجوزها را بازبینی کن'
    : 'وضعیت پایدار است — یک مهارت جدید تمرین کن (self-elevation فعال می‌ماند)';
  const ev: SelfEval = { idealGap, oughtGap, topShortfall: top ? `${top.tool} (${Math.round((top.ok / top.n) * 100)}% ok)` : errorRate > 0.25 ? 'run errors' : '—', action };
  await dbOp('self_eval/add', { idealGap: ev.idealGap, oughtGap: ev.oughtGap, topShortfall: ev.topShortfall, action: ev.action }).catch(() => undefined);
  return ev;
}

export async function history(limit = 20): Promise<SelfEvalRow[]> {
  return dbOp<SelfEvalRow[]>('self_eval/list', { limit }).catch(() => []);
}

/** Should the agent surface a growth proposal in this chat? (hysteresis) */
export function shouldPropose(ev: SelfEval): boolean {
  return ev.idealGap >= 0.3 || ev.oughtGap >= 0.2;
}
