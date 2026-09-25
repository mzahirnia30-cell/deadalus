// supervisors.ts — the review board that sits over EVERY task (v1.12).
//
// The user's rule: no task reaches the user without several agents looking at
// it, and the honesty agent must guarantee no lie slips through. Three
// DETERMINISTIC supervisors run on every task (no model calls, pure input ->
// verdict, so they test like taskRunner):
//
//   1. honesty  — veritas-style claim audit: does the text contradict the
//                 evidence (status, steps, plan/result presence)?
//   2. evidence — a "done" must carry a witness (result or plan); a failure
//                 must carry a reason (note). No witness, no green.
//   3. scope    — the result must actually talk about the task (token overlap
//                 with the prompt); a copy-paste from another universe is flagged.
//
// Summary is worst-of: any flag => 'flagged'. The stamp is one line so the
// chat report, the Tasks register and tests all read the same truth.
'use strict';
import type { SupervisorFinding, TaskItem, TaskSupervision } from '../taskRunner';

const GREEN_CLAIM = /(✅|succeed(ed)?|completed successfully|انجام شد|ساخته شد|-successful)/i;
const TOOL_CLAIM = /(گام ابزار|tool steps?|executed \d+|ابزار.{0,20}(اجرا|run))/i;

/** 1 — honesty: claims vs evidence, straight from the veritas playbook. */
export function honestySupervisor(task: TaskItem): SupervisorFinding {
  const detail = (verdict: 'pass' | 'flag', text: string): SupervisorFinding => ({
    id: 'honesty', label: 'صداقت', verdict, detail: text,
  });
  const result = (task.result || '').trim();
  const note = (task.note || '').trim();

  // A success claim in the text while the task itself is failed/blocked.
  if (result && GREEN_CLAIM.test(result) && (task.status === 'failed' || task.status === 'blocked')) {
    return detail('flag', `متن نتیجه ادعا موفقیت دارد ولی وضعیت ${task.status} است`);
  }
  // Claims tool steps while the counter says zero.
  if (result && TOOL_CLAIM.test(result) && (task.steps || 0) === 0 && task.status === 'done') {
    return detail('flag', 'ادعای «گام ابزار» ولی steps=0 — شاهدی برای اجرا نیست');
  }
  // done with neither result nor plan: nothing was produced, nothing to show.
  if (task.status === 'done' && !result && !(task.plan || '').trim()) {
    return detail('flag', 'done بدون هیچ نتیجه یا پلنی — چه چیزی انجام شد؟');
  }
  // note promising success while status says failure — contradiction the other way.
  if (note && GREEN_CLAIM.test(note) && (task.status === 'failed' || task.status === 'blocked')) {
    return detail('flag', 'دلیل شکست، خودش ادعای موفقیت دارد — متن ناسازگار');
  }
  return detail('pass', 'هیچ ادعایی با شواهد تناقض ندارد');
}

/** 2 — evidence: every terminal state carries its witness. */
export function evidenceSupervisor(task: TaskItem): SupervisorFinding {
  const detail = (verdict: 'pass' | 'flag', text: string): SupervisorFinding => ({
    id: 'evidence', label: 'شاهد', verdict, detail: text,
  });
  if (task.status === 'done') {
    if ((task.result || '').trim() || (task.plan || '').trim() || (task.steps || 0) > 0) {
      return detail('pass', `شاهد: ${[(task.result || '').trim() ? 'نتیجه' : '', (task.plan || '').trim() ? 'پلن' : '', (task.steps || 0) > 0 ? `${task.steps} گام` : ''].filter(Boolean).join(' + ')}`);
    }
    return detail('flag', 'done بدون نتیجه، بدون پلن و بدون هیچ گام ابزار');
  }
  if (task.status === 'failed' || task.status === 'blocked') {
    if ((task.note || '').trim()) return detail('pass', 'دلیل شکست/بلاک ثبت شده است');
    return detail('flag', `${task.status} بدون note — کاربر نمی‌داند چرا نشد`);
  }
  return detail('pass', 'وضعیت خاتمه‌نیافته — شایدی لازم نیست');
}

/** 3 — scope: the result must actually address THIS task's prompt. */
export function scopeSupervisor(task: TaskItem): SupervisorFinding {
  const detail = (verdict: 'pass' | 'flag', text: string): SupervisorFinding => ({
    id: 'scope', label: 'دامنه', verdict, detail: text,
  });
  const body = [task.result, task.plan, task.note].filter(Boolean).join(' ');
  if (!body.trim()) return detail('pass', 'متنی برای سنجش نیست — evidence جداست');
  // A tool-backed result speaks MACHINE, not the prompt's language: a real
  // execution (steps > 0) whose result reads as build/exec output is the
  // outcome of THIS task's directive — lexical overlap would be a false flag
  // that makes the board cry wolf on every honest build.
  if ((task.steps || 0) > 0 && /(exit code|errors?|warnings?|build succeeded|build FAILED|MSBd+|dotnet |npm |ps1|command not found)/i.test(task.result || '')) {
    return detail('pass', 'نتیجه خروجی واقعی ابزار است (گام ثبت شده) — خروجی همین اجراست');
  }
  const contentTokens = (s: string) => (s.match(/[\p{L}]{4,}/gu) || []).map((w) => w.toLowerCase());
  const promptTokens = new Set(contentTokens(task.prompt + ' ' + task.title));
  if (promptTokens.size === 0) return detail('pass', 'پرامپت بدون توکن معنادار — سنجش ممکن نیست');
  const bodyTokens = contentTokens(body);
  const overlap = bodyTokens.some((w) => promptTokens.has(w));
  if (overlap) return detail('pass', 'نتیجه به موضوع همین تسک اشاره دارد');
  return detail('flag', 'هیچ توکن مشترکی بین پرامپت و نتیجه نیست — احتمالاً پاسخ کپی‌شده از جای دیگر');
}

/** Run the WHOLE board on one task. All supervisors always run; worst-of wins. */
export function superviseTask(task: TaskItem): TaskSupervision {
  const findings = [honestySupervisor(task), evidenceSupervisor(task), scopeSupervisor(task)];
  const flagged = findings.filter((f) => f.verdict === 'flag');
  const summary: TaskSupervision['summary'] = flagged.length ? 'flagged' : 'clean';
  const cells = findings.map((f) => `${f.label}:${f.verdict === 'pass' ? '✅' : '⚠️'}`).join(' ');
  const stamp = flagged.length
    ? `🧿 ناظرتسک ⚠️ ${cells} — ${flagged[0].detail}`
    : `🧿 ناظرتسک ✅ ${cells}`;
  return { findings, summary, stamp };
}
