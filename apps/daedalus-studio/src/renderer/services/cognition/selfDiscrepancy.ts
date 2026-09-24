// selfDiscrepancy — Higgins (1987) operationalized. Three self-states:
//   actual — measured from runs/tool stats (never asserted without data)
//   ideal  — what the skills/standards demand (aspiration)
//   ought  — duties from the user + governance (permissions, honesty rules)
// Two gaps, two distinct responses (the theory's core claim):
//   actual↔ideal gap → growth mode (propose upgrades — dejection analog)
//   actual↔ought gap → vigilance mode (disclose honestly — agitation analog)
// Fabrication is what happens when an agent answers a vigilance question
// with a growth answer; this engine makes that mismatch checkable.
'use strict';
import { dbOp, type RunRow, type ToolRow } from './dbClient';

export interface SelfState {
  actual: {
    runs: number; errorRate: number; avgSteps: number;
    failingTools: Array<{ tool: string; okPct: number; n: number }>;
    tokensLast24h: { tin: number; tout: number };
  };
  idealGap: number;   // 0..1
  oughtGap: number;   // 0..1
  mode: 'growth' | 'vigilance' | 'stable';
  disclosure: string; // honest Persian sentence the chat may surface
}

/**
 * The theory's core claim as one rule: a duty gap (ought) outranks an
 * aspiration gap (ideal), and only a substantial ideal gap is worth acting on.
 */
export function selectMode(idealGap: number, oughtGap: number): SelfState['mode'] {
  if (oughtGap >= 0.2) return 'vigilance';
  return idealGap >= 0.3 ? 'growth' : 'stable';
}

/** Compute the current self-state from durable data. */
export async function computeSelfState(): Promise<SelfState> {
  const runs = await dbOp<RunRow[]>('run/list', { limit: 20 }).catch(() => [] as RunRow[]);
  const tools = await dbOp<ToolRow[]>('tool/list', { limit: 25 }).catch(() => [] as ToolRow[]);
  const tokens = await dbOp<{ last24h: { tin: number; tout: number } }>('token/summary').catch(() => ({ last24h: { tin: 0, tout: 0 } }));
  const recent = runs.filter((r) => r.status !== 'running');
  const errorRate = recent.length ? recent.filter((r) => r.status === 'error').length / recent.length : 0;
  const avgSteps = recent.length ? recent.reduce((s, r) => s + r.steps, 0) / recent.length : 0;
  const failingTools = tools
    .filter((t) => t.n >= 2 && t.ok / t.n < 0.7)
    .map((t) => ({ tool: t.tool, okPct: Math.round((t.ok / t.n) * 100), n: t.n }))
    .sort((a, b) => a.okPct - b.okPct)
    .slice(0, 3);
  // ideal: standards demand <25% error rate and no failing tools
  const idealGap = Math.min(1, Math.max(0, errorRate - 0.25) / 0.5 + Math.min(0.4, failingTools.length * 0.13));
  // ought: violations = error runs whose ought_gap was flagged + tool failures on gated tools
  const oughtViolations = recent.filter((r) => (r.ought_gap ?? 0) > 0.5).length;
  const oughtGap = Math.min(1, oughtViolations / Math.max(1, recent.length) + (failingTools.some((f) => /execute|command|write/i.test(f.tool)) ? 0.2 : 0));
  const mode = selectMode(idealGap, oughtGap);
  const disclosure =
    mode === 'vigilance'
      ? `در ${oughtViolations} از ${recent.length || '—'} اجرای اخیر، تعهدی (مجوز/ابزار الزامی) برآورده نشد — پیش از ادامه، دقیق می‌گویم چه چیزی لازم است: سوئیچ مربوطه یا دسترسی را فعال کن.`
      : mode === 'growth'
      ? `عملکرد واقعی من با استانداردهای خودم فاصله دارد (نرخ خطا ${Math.round(errorRate * 100)}٪${failingTools.length ? `؛ ابزار ضعیف: ${failingTools[0].tool} (${failingTools[0].okPct}٪)` : ''}) — پیشنهاد ارتقای مشخصی خواهم داد.`
      : 'عملکرد واقعی من در محدودهٔ استانداردهای خودم است — با داده ادعا می‌کنم، نه با حس.';
  return {
    actual: { runs: recent.length, errorRate, avgSteps: Math.round(avgSteps), failingTools, tokensLast24h: tokens.last24h },
    idealGap, oughtGap, mode, disclosure,
  };
}

/** Compact block for the prompt compiler (the "ought" fragment). */
export function selfStateBlock(s: SelfState): string {
  return `[خود-ارزیابی بر پایهٔ داده — Self-Discrepancy]
حالت: ${s.mode === 'vigilance' ? 'نظارت (شکاف بایدها)' : s.mode === 'growth' ? 'رشد (شکاف آرمانی)' : 'پایدار'}
واقعی: ${s.actual.runs} run اخیر، نرخ خطا ${Math.round(s.actual.errorRate * 100)}٪، توکن ۲۴ساعت ${s.actual.tokensLast24h.tin + s.actual.tokensLast24h.tout}
${s.actual.failingTools.length ? `ابزارهای ضعیف: ${s.actual.failingTools.map((f) => `${f.tool} ${f.okPct}٪`).join('، ')}` : 'ابزارها سالم'}
قاعده: ادعا فقط با داده؛ شکاف بایدها → افشای صادقانه؛ شکاف آرمانی → پیشنهاد ارتقای مشخص.`;
}
