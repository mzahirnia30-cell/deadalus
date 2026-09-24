// agentRouter — dynamic routing of a user turn: which tools are allowed,
// whether an MCP design pipeline should run, and which model profile fits.
// Rules are cheap and deterministic (the LLM still sees the routed hint).
'use strict';

export type Intent = 'design' | 'analysis' | 'coding' | 'recall' | 'smalltalk' | 'task';

export interface RouteDecision {
  intent: Intent;
  allowBuiltins: string[];   // built-in tool names the loop should expose
  preferMcp: boolean;        // likely needs MCP servers
  modelProfile: 'fast' | 'balanced' | 'deep';
  reason: string;            // shown in the trace (decision traceability)
}

const DESIGN_HINTS = /(طرح|پلان|نما|معماری|ویلا|برج|ساختمان|طبقه|design|plan|facade|floor)/i;
const ANALYSIS_HINTS = /(تحلیل|آمار|بازبینی|مقایسه|analyze|review|compare|critique)/i;
const CODE_HINTS = /(کد|اسکریپت|باگ|خطا|کامپایل|code|script|bug|error|compile|revit api|pyrevit)/i;
const RECALL_HINTS = /(یادت|قبلا|گفتی|memory|remember|last time|پروژه (قبلی|گذشته))/i;

export function route(input: string, hasMcp: boolean): RouteDecision {
  const t = (input || '').slice(0, 2000);
  if (DESIGN_HINTS.test(t)) {
    return {
      intent: 'design',
      allowBuiltins: ['design_preview', 'archdaily_import', 'web_search', 'agent_learn'],
      preferMcp: hasMcp,
      modelProfile: 'balanced',
      reason: 'علائم طراحی معماری — ابزارهای طراحی فعال شد',
    };
  }
  if (CODE_HINTS.test(t)) {
    return { intent: 'coding', allowBuiltins: ['run_command', 'fs_read', 'fs_write', 'agent_learn'], preferMcp: false, modelProfile: 'deep', reason: 'علائم کدنویسی — دسترسی فایل/شل فعال' };
  }
  if (ANALYSIS_HINTS.test(t)) {
    return { intent: 'analysis', allowBuiltins: ['web_search', 'web_fetch', 'design_preview'], preferMcp: hasMcp, modelProfile: 'balanced', reason: 'درخواست تحلیل — جست‌وجو و داده فعال' };
  }
  if (RECALL_HINTS.test(t)) {
    return { intent: 'recall', allowBuiltins: ['agent_learn'], preferMcp: false, modelProfile: 'fast', reason: 'یادآوری حافظه — حافظهٔ سلسله‌مراتبی تزریق شد' };
  }
  if (t.length < 40 && !/[؟?]/.test(t)) {
    return { intent: 'smalltalk', allowBuiltins: [], preferMcp: false, modelProfile: 'fast', reason: 'پیام کوتاه — بدون ابزار' };
  }
  return { intent: 'task', allowBuiltins: ['web_search', 'fs_read', 'agent_learn'], preferMcp: false, modelProfile: 'balanced', reason: 'تسک عمومی' };
}
