// experienceLearning — the reflection step after each run. Mines what
// actually happened (tool_results + outcome) into durable procedural
// knowledge: new lessons, weight bumps, skill win/loss stats.
'use strict';
import { dbOp, type ToolRow } from './dbClient';
import { learn } from './memoryHierarchy';

export interface RunExperience {
  runId: string;
  task: string;
  status: 'done' | 'error' | 'stopped';
  toolsUsed: string[];
  toolsFailed: string[];
  userComplaint: boolean;
}

/** Rules derived from a single run's observed behavior. */
export function deriveRules(x: RunExperience): string[] {
  const rules: string[] = [];
  for (const t of x.toolsFailed) {
    if (t === 'web_search') rules.push('web_search قبل از استفاده، در دسترس‌بودن را با نتیجهٔ خالی نپذیر — یک بار تکرار کن و بعد خطای واقعی بده');
    if (t.startsWith('revit')) rules.push(`ابزار ${t} نیاز به Revit باز روی WS 8083 دارد — قبل از زنجیره، اتصال را چک کن`);
    if (t === 'design_execute') rules.push('design_execute فقط پس از تأیید صریح کاربر اجرا شود');
  }
  if (x.status === 'error' && x.toolsUsed.length === 0) {
    rules.push('خطای بدون هیچ ابزاری یعنی پرامپت ناقص بود — برای تسک‌های مشابه، اول ابزار مناسب را روت کن');
  }
  return rules;
}

/** Reflect on a finished run: persist lessons + skill outcomes.
 *  Returns ONLY the rules that really landed in the lessons table. */
export async function reflect(x: RunExperience): Promise<string[]> {
  const rules = deriveRules(x);
  const persisted: string[] = [];
  for (const r of rules) {
    if (await learn(r, 'self')) persisted.push(r);
  }
  // skill outcome: a run that needed tools and finished without error = win
  if (x.toolsUsed.length) {
    const win = x.status === 'done' && x.toolsFailed.length === 0;
    for (const t of new Set(x.toolsUsed)) {
      await dbOp('skill/record', { skill: t, win }).catch(() => undefined);
    }
  }
  return persisted;
}

export async function toolStats(): Promise<ToolRow[]> {
  try { return await dbOp<ToolRow[]>('tool/list', { limit: 25 }); } catch { return []; }
}
