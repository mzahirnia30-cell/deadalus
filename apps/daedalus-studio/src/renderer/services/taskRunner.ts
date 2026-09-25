// taskRunner — the pure half of Task mode (Plan · Build · Plan+Build).
//
// Task mode is the difference between "answer my message" and "run my brief":
// the agent defines its own task list, plans each task, builds each task with the
// real tool loop, and closes with a short report plus 2–4 next steps.
//
// Everything here is deterministic and I/O-free so it can be tested directly:
// the decompose prompt, the parser, the per-phase directive, the suggestion
// parser and its deterministic fallback, and the progress arithmetic the panel
// renders. The store (chatStore.sendTask) owns the model calls, the tool loop and
// persistence — this file never touches `window`.
'use strict';

export type TaskMode = 'plan' | 'build' | 'plan+build';
export type TaskPhase = 'plan' | 'build';
export type TaskStatus = 'pending' | 'planning' | 'building' | 'done' | 'failed' | 'blocked';

// NOTE: TaskItem + supervision types are declared below the status table.

// The task status table: one owner. The chat panel and the Tasks register read the
// same glyphs and colours, so they can never disagree about what a status looks like.
export const STATUS_GLYPH: Record<TaskStatus, string> = { pending: '○', planning: '◐', building: '●', done: '✓', failed: '✕', blocked: '⛔' };
export const STATUS_CLASS: Record<TaskStatus, string> = {
  pending: 'text-surface-400', planning: 'text-primary-500', building: 'text-primary-600',
  done: 'text-success', failed: 'text-error', blocked: 'text-error',
};

export interface TaskItem {
  id: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  plan?: string; // the plan phase output (Plan / Plan+Build)
  result?: string; // the build phase output (Build / Plan+Build)
  note?: string; // why it failed or is blocked — never a fake "done"
  steps?: number; // tool steps the build actually executed
  /** Supervisor chain verdict (v1.12) — honesty/evidence/scope review of THIS task. */
  supervision?: TaskSupervision;
}

/** One supervisor's verdict on one task. */
export interface SupervisorFinding {
  id: 'honesty' | 'evidence' | 'scope';
  label: string;
  verdict: 'pass' | 'flag';
  detail: string;
}

/** The full review board result for a task — always all supervisors, worst-of summary. */
export interface TaskSupervision {
  findings: SupervisorFinding[];
  summary: 'clean' | 'flagged';
  /** One-line stamp for the report and the Tasks register. */
  stamp: string;
}

export interface TaskRunMode {
  id: TaskMode;
  label: string;
  fa: string;
  hintEn: string;
  hintFa: string;
}

export const TASK_MODES: TaskRunMode[] = [
  { id: 'plan', label: 'Plan', fa: 'پلن', hintEn: 'Break the brief into tasks and deliver a plan for each. No tools run, nothing is changed.', hintFa: 'بریف را به تسک می‌شکند و برای هر تسک پلن می‌دهد؛ هیچ ابزاری اجرا نمی‌شود.' },
  { id: 'build', label: 'Build', fa: 'بیلد', hintEn: 'Break the brief into tasks and execute each one with the tool loop.', hintFa: 'بریف را به تسک می‌شکند و هر تسک را با ابزارها اجرا می‌کند.' },
  { id: 'plan+build', label: 'Plan + Build', fa: 'پلن + بیلد', hintEn: 'Plan every task first, then build them in the same run — the fastest honest path.', hintFa: 'اول برای همه پلن می‌دهد، بعد در همان اجرا همه را می‌سازد.' },
];

export const DEFAULT_TASK_MODE: TaskMode = 'plan+build';

export const modeLabel = (mode: TaskMode): string =>
  (TASK_MODES.find((m) => m.id === mode) || TASK_MODES[2]).label;

/** The phases a mode runs, in order. */
export function phasesFor(mode: TaskMode): TaskPhase[] {
  if (mode === 'plan') return ['plan'];
  if (mode === 'build') return ['build'];
  return ['plan', 'build'];
}

/** A plan is never more than a handful of tasks: 20 steps is a to-do dump. */
export const MAX_TASKS = 8;
export const MAX_SUGGESTIONS = 4;

let taskSeq = 0;
export function newTask(title: string, prompt: string): TaskItem {
  taskSeq += 1;
  return { id: 't' + taskSeq, title: title.trim().slice(0, 120) || 'Task', prompt: prompt.trim(), status: 'pending' };
}

/** No decomposition (no model, or a model that ignored the format): one task. */
export function singleTask(brief: string): TaskItem[] {
  const first = brief.trim().split(/[\n.،؟?]/)[0].trim();
  return [newTask(first.slice(0, 80) || 'Brief', brief)];
}

export function decomposePrompt(brief: string): string {
  return [
    'You are the planning half of DAEDALUS. Split the brief below into AT MOST ' + MAX_TASKS + ' executable tasks.',
    'Rules:',
    '- A task is a unit of work with one verifiable outcome (not a topic).',
    '- Order them so earlier tasks produce what later tasks need.',
    '- Do not invent scope the brief does not ask for.',
    `- Output ONLY a fenced block, exactly:\n\`\`\`tasks\n[{"title":"…","prompt":"…"}]\n\`\`\``,
    '- "prompt" must be self-contained: it will be sent to an agent that does not see the others.',
    '',
    'BRIEF:',
    brief,
  ].join('\n');
}

function fenced(text: string, tag: string): { inner: string; body: string } | null {
  const re = new RegExp('```' + tag + '\\s*\\n([\\s\\S]*?)```', 'i');
  const m = text.match(re);
  if (!m) return null;
  return { inner: m[1], body: text.replace(re, '').trim() };
}

/**
 * Parse a decompose answer. Returns `parsed: false` when the model ignored the
 * format, so the caller can say so instead of pretending the brief was split.
 */
export function parseTasks(text: string, brief: string): { tasks: TaskItem[]; parsed: boolean; body: string } {
  const block = fenced(text || '', 'tasks');
  const raw = (block ? block.inner : text) || '';
  let list: unknown = null;
  try {
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start !== -1 && end > start) list = JSON.parse(raw.slice(start, end + 1));
  } catch { list = null; }
  if (!Array.isArray(list)) {
    // Fall back to a numbered / bulleted list, which models emit just as often.
    const lines = raw.split('\n').map((l) => l.trim()).filter((l) => /^([-*]|\d+[.)])\s+/.test(l));
    if (lines.length) {
      const tasks = lines.slice(0, MAX_TASKS)
        .map((l) => l.replace(/^([-*]|\d+[.)])\s+/, '').trim())
        .filter(Boolean)
        .map((t) => newTask(t, t));
      if (tasks.length) return { tasks, parsed: true, body: (block?.body ?? text).trim() };
    }
    return { tasks: singleTask(brief), parsed: false, body: ((block?.body ?? text) || '').trim() };
  }
  const tasks: TaskItem[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as { title?: unknown; prompt?: unknown; task?: unknown };
    const title = typeof e.title === 'string' ? e.title : typeof e.task === 'string' ? e.task : '';
    const prompt = typeof e.prompt === 'string' ? e.prompt : title;
    if (!title && !prompt) continue;
    tasks.push(newTask(title || prompt, prompt || title));
    if (tasks.length >= MAX_TASKS) break;
  }
  if (!tasks.length) return { tasks: singleTask(brief), parsed: false, body: ((block?.body ?? text) || '').trim() };
  return { tasks, parsed: true, body: ((block?.body ?? text) || '').trim() };
}

const LANGUAGE_RULE = 'Answer in the language of the BRIEF (Persian brief → Persian answer).';

/** The instruction for one phase of one task. */
export function taskDirective(phase: TaskPhase, task: TaskItem, brief?: string): string {
  if (phase === 'plan') {
    return [
      'PLAN PHASE — plan only, execute nothing.',
      'Deliver: the concrete steps, the tools/data each step needs, and the acceptance check that proves it worked.',
      'Name real numbers where they exist (areas, counts, tolerances). If a fact is missing, say which fact is missing — never invent it.',
      LANGUAGE_RULE,
      '',
      'TASK: ' + task.title,
      'BRIEF: ' + task.prompt,
      brief && brief !== task.prompt ? '\nORIGINAL BRIEF:\n' + brief : '',
    ].filter(Boolean).join('\n');
  }
  return [
    'BUILD PHASE — execute the task now, with the tools available to you.',
    'Use a tool whenever the task needs a fact you do not have. Report what actually happened, including tool failures.',
    LANGUAGE_RULE,
    'Finish with a fenced block of 2–4 concrete next steps the user can click (JSON array of strings):',
    '```suggestions\n["…"]\n```',
    'Only propose steps that follow from what you actually did; omit the block if there are none.',
    '',
    'TASK: ' + task.title,
    'BRIEF: ' + task.prompt,
    task.plan ? '\nAPPROVED PLAN (follow it; say so if reality contradicts it):\n' + task.plan : '',
  ].filter(Boolean).join('\n');
}

// ---- ask_user: the agent's option-question contract (v1.10) -------------------

/**
 * System-prompt guidance: when to stop and ask the human instead of guessing.
 * Exported so tests pin the exact wording the loop relies on.
 */
export const ASK_USER_GUIDANCE = [
  'WHEN TO ASK THE USER (ask_user tool):',
  '- A decision is the USER\'s to make (budget, style, demolition, anything hard to undo) — ask, do not guess.',
  '- The brief is ambiguous in a way that changes the result materially.',
  '- Ask at most once per turn; 2–4 concrete options; a free-text answer is always allowed.',
].join('\n');

/**
 * Compile one ask_user request into the fenced block the renderer parses.
 * Options are trimmed, deduped, capped at 4; empty questions fail loudly.
 */
export function agentQuestion(question: string, options: string[]): string {
  const q = String(question || '').trim();
  if (!q) throw new Error('agentQuestion requires a non-empty question.');
  const seen = new Set<string>();
  const opts = (Array.isArray(options) ? options : [])
    .map((o) => String(o || '').trim())
    .filter((o) => { if (!o || seen.has(o)) return false; seen.add(o); return true; })
    .slice(0, 4);
  return '```ask-user\n' + JSON.stringify({ question: q, options: opts }) + '\n```';
}

/** Parse one ask-user block out of model text. Malformed → null (honest). */
export function parseAgentQuestion(text: string): { question: string; options: string[] } | null {
  const m = /```ask-user\s*([\s\S]*?)```/i.exec(text || '');
  if (!m) return null;
  let obj: unknown = null;
  try { obj = JSON.parse(m[1].trim()); } catch { return null; }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as { question?: unknown; options?: unknown };
  if (typeof rec.question !== 'string' || !rec.question.trim()) return null;
  const options = Array.isArray(rec.options)
    ? rec.options.filter((o): o is string => typeof o === 'string' && !!o.trim()).map((o) => o.trim()).slice(0, 4)
    : [];
  return { question: rec.question.trim(), options };
}

/** Parse the optional suggestions block; the body keeps everything else. */
export function parseSuggestions(text: string): { body: string; suggestions: string[] } {
  const src = text || '';
  const block = fenced(src, 'suggestions');
  if (!block) return { body: src.trim(), suggestions: [] };
  let list: unknown = null;
  try {
    const start = block.inner.indexOf('[');
    const end = block.inner.lastIndexOf(']');
    if (start !== -1 && end > start) list = JSON.parse(block.inner.slice(start, end + 1));
  } catch { list = null; }
  const fromList = Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
  const fromLines = block.inner.split('\n')
    .map((l) => l.trim().replace(/^([-*]|\d+[.)])\s+/, '').replace(/^["']|["'],?$/g, '').trim())
    .filter((l) => l && !/^[[\]]$/.test(l));
  const suggestions = (fromList.length ? fromList : fromLines)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_SUGGESTIONS);
  return { body: block.body.trim(), suggestions };
}

/**
 * Deterministic next steps when the model offered none: derived from the task
 * list and what actually happened, never from a guess about the project.
 */
export function fallbackSuggestions(tasks: TaskItem[], opts: { designed?: boolean; revitReady?: boolean } = {}): string[] {
  const out: string[] = [];
  const failed = tasks.filter((t) => t.status === 'failed' || t.status === 'blocked');
  if (failed.length) out.push('تسکهای ناموفق را دوباره اجرا کن: ' + failed.slice(0, 2).map((t) => t.title).join(' · '));
  if (opts.designed) {
    out.push('این طرح را در Revit اجرا کن');
    out.push('پلان طبقهها را به PDF/Markdown بیرون بده');
  }
  if (opts.revitReady) out.push('مدل Revit را بازبینی کن و اتاقها و سطحها را کنترل کن');
  const pending = tasks.filter((t) => t.status === 'pending');
  if (pending.length) out.push('تسکهای باقیمانده را ادامه بده: ' + pending.slice(0, 2).map((t) => t.title).join(' · '));
  out.push('یک سناریوی جایگزین برای همین بریف بساز و با این مقایسه کن');
  return [...new Set(out)].slice(0, MAX_SUGGESTIONS);
}

export interface TaskProgress { total: number; done: number; failed: number; blocked: number; active: number; pct: number; label: string; labelFa: string; }

export function taskProgress(tasks: TaskItem[]): TaskProgress {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'done').length;
  const failed = tasks.filter((t) => t.status === 'failed').length;
  const blocked = tasks.filter((t) => t.status === 'blocked').length;
  const active = tasks.filter((t) => t.status === 'planning' || t.status === 'building').length;
  const pct = total ? Math.round(((done + failed + blocked) / total) * 100) : 0;
  return {
    total, done, failed, blocked, active, pct,
    label: `${done + failed + blocked}/${total} tasks · ${done} done${failed ? ` · ${failed} failed` : ''}${blocked ? ` · ${blocked} blocked` : ''}`,
    labelFa: `${done + failed + blocked} از ${total} تسک · ${done} انجامشده${failed ? ` · ${failed} ناموفق` : ''}${blocked ? ` · ${blocked} بلاک` : ''}`,
  };
}

/** The closing message for the run: counts, per-task outcome, nothing invented. */
export function taskReport(tasks: TaskItem[], mode: TaskMode): string {
  const p = taskProgress(tasks);
  const lines: string[] = [];
  lines.push(`**حالت تسک · ${modeLabel(mode)}** — ${p.labelFa}`);
  lines.push('');
  for (const t of tasks) {
    const mark = t.status === 'done' ? '✅' : t.status === 'failed' ? '❌' : t.status === 'blocked' ? '⛔' : '•';
    lines.push(`${mark} ${t.title}${t.steps ? ` — ${t.steps} گام ابزار` : ''}${t.note ? ` — ${t.note}` : ''}`);
    if (t.result) lines.push('  ' + t.result.split('\n').slice(0, 3).join(' ').slice(0, 220));
    if (t.supervision) lines.push('  ' + t.supervision.stamp);
  }
  const flagged = tasks.filter((t) => t.supervision?.summary === 'flagged');
  if (flagged.length) {
    lines.push('');
    lines.push(`🧿 ناظرتسک: ${flagged.length} تسک علامت خورده — جزئیات در ردیف همان تسک است (هیچ دروغی بی‌نشان نمی‌ماند).`);
  }
  if (p.failed || p.blocked) {
    lines.push('');
    lines.push('تسکهای ناموفق/بلاکشده واقعاً اجرا نشدهاند — دلیلشان بالا نوشته شده است.');
  }
  return lines.join('\n');
}
