// veritas — the honesty engine (v1.9). When the user's `truth` switch is ON,
// every agent turn's claims are checked against the evidence the turn actually
// produced: tool calls in the trace, files really written, images with real
// bytes. Claims without evidence are labeled, contradictions are surfaced —
// the stamp renders under the message, the rule text reaches every prompt.
// Veritas never edits the message; it stamps it, so the reader decides.
'use strict';

export type Verdict = 'verified' | 'unverified' | 'contradicted';

export interface ClaimCheck {
  claim: string;      // the sentence that made a checkable claim
  kind: 'tool' | 'file' | 'image' | 'command';
  verdict: Verdict;
  evidence?: string;  // what in the trace supports/contradicts it
}

export interface VeritasReport {
  checks: ClaimCheck[];
  summary: Verdict;   // worst-of: contradicted > unverified > verified
  stamp: string;      // human-readable stamp, fa/en mixed style used by the app
}

// Persian is SOV: the object comes before the verb, so the patterns must read
// "<object> را <verb>" (e.g. ابزار design_preview را اجرا کردم) — not EN SVO.
const TOOL_CALLED = /(ابزار|tool)\s+([a-zA-Z_][\w.]*)\s*(را)?\s*(اجرا\s*کردم|اجرا\s*شد|call(ed)?|ran|run)/i;
const MADE_FILE = /([\w./\\-]+\.(tsx?|jsx?|py|json|md|css|html|txt|rvt|ifc))\s*(را)?\s*(ساختم|نوشتم|ایجاد\s*کردم|created|wrote|saved)/i;
const MADE_IMAGE = /(تصویر|رندر|image|render)\s*(را)?\s*(تولید\s*(کردم|شد)|ساختم|generated|created|made)/i;
const RAN_COMMAND = /(دستور|command)[\s\S]{0,40}(اجرا\s*کردم|اجرا\s*شد|ran|run|executed)/i;

function worst(checks: ClaimCheck[]): Verdict {
  if (checks.some((c) => c.verdict === 'contradicted')) return 'contradicted';
  if (checks.some((c) => c.verdict === 'unverified')) return 'unverified';
  return 'verified';
}

const STAMPS: Record<Verdict, string> = {
  verified: '✅ همهٔ ادعاهای این پیام با رد ابزار تأیید شد',
  unverified: '⚠️ بخشی از ادعاهای این پیام شاهدی در رد ابزار ندارد',
  contradicted: '❌ این پیام با رد ابزار همان نوبت در تناقض است',
};

/**
 * Check one assistant message against what the turn actually did.
 * `trace` is the turn's tool-call ledger as the loop records it.
 */
export function auditTurn(
  message: string,
  trace: Array<{ tool: string; ok: boolean; summary?: string }>
): VeritasReport {
  const checks: ClaimCheck[] = [];
  const toolNames = new Set(trace.map((t) => t.tool));

  // 1. "I called tool X" — must appear in the trace.
  for (const m of message.match(new RegExp(TOOL_CALLED.source, 'gi')) || []) {
    const name = (m.match(TOOL_CALLED)?.[2] || '').replace(/\.$/, '');
    if (!name) continue;
    const ran = toolNames.has(name);
    checks.push({
      claim: m,
      kind: 'tool',
      verdict: ran ? 'verified' : 'contradicted',
      evidence: ran ? `trace: ${name}` : `trace has none of: ${name}`,
    });
  }

  // 2. "file.ext را ساختم" — a fs write with that path must be in the trace.
  for (const m of message.match(new RegExp(MADE_FILE.source, 'gi')) || []) {
    const file = (m.match(MADE_FILE)?.[1] || '').replace(/[.,،]+$/, '');
    if (!file) continue;
    const hit = trace.find((t) => (t.summary || '').includes(file) && /write|create|save/i.test(t.tool + ' ' + (t.summary || '')));
    checks.push({
      claim: m,
      kind: 'file',
      verdict: hit ? 'verified' : 'unverified',
      evidence: hit ? `trace: ${hit.tool}` : 'no matching fs write in trace',
    });
  }

  // 3. "I generated an image" — an image tool must have succeeded (real bytes).
  if (MADE_IMAGE.test(message)) {
    const img = trace.find((t) => /image/.test(t.tool));
    checks.push({
      claim: (message.match(MADE_IMAGE)?.[0]) || 'image generation claim',
      kind: 'image',
      verdict: img && img.ok ? 'verified' : img ? 'contradicted' : 'unverified',
      evidence: img ? `trace: ${img.tool} (${img.ok ? 'ok' : 'failed'})` : 'no image tool call in trace',
    });
  }

  // 4. "I ran a command" — sys:exec must be in the trace.
  if (RAN_COMMAND.test(message)) {
    const exec = trace.find((t) => /exec|terminal|sys/.test(t.tool));
    checks.push({
      claim: (message.match(RAN_COMMAND)?.[0]) || 'command claim',
      kind: 'command',
      verdict: exec ? (exec.ok ? 'verified' : 'contradicted') : 'unverified',
      evidence: exec ? `trace: ${exec.tool}` : 'no exec call in trace',
    });
  }

  return { checks, summary: worst(checks), stamp: STAMPS[worst(checks)] };
}

// ---- The prompt-side contract (injected when the `truth` switch is ON) --------

export function veritasPromptBlock(): string {
  return [
    'VERITAS — the honesty contract (active; the truth switch is ON):',
    '- Every checkable claim you make must carry its evidence: what tool produced it, which file holds it, what number came from where.',
    '- Claim format: state the claim, then the source in the same sentence (e.g. "پوش ۶۷.۵ m² — خروجی design_preview").',
    '- Never report a tool result you did not receive; a failed tool is reported with its real error, once, then an alternative.',
    '- If you have no evidence, say "بدون شاهد" / "unverified" instead of asserting. Unverified claims are stamped ⚠️ by the app — that stamp is correct.',
    '- Architecture-theory statements (definitions, history) do not need tool evidence; state them as knowledge, not as measurements.',
  ].join('\n');
}
