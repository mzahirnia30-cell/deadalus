// localAI.ts — the OFFLINE co-pilot probe (v1.11).
//
// LM Studio serves an OpenAI-compatible API on localhost:1234, and this machine
// hosts the Qwen 3.5 9B we fine-tuned for Revit work. When the network is gone
// that is the only brain left — so the app must be able to ask whether it is
// REALLY there. This module answers with what the server actually replied:
// a 200 + the model ids it listed, or a real error ("connection refused",
// "no response in 2.5s", "unexpected shape"). It never reports a fake ready.
'use strict';

export interface LocalProbeResult {
  /** The server answered GET /v1/models with usable model ids. */
  ok: boolean;
  baseUrl: string;
  /** Model ids the SERVER listed (never a hard-coded guess). */
  models: string[];
  /** The id the app would use — the fine-tuned Revit/Qwen model when present. */
  model: string | null;
  /** The real reason when ok is false. */
  error?: string;
  /** What the user can do about it. */
  hint?: string;
  /** Round-trip time of the probe. */
  ms: number;
}

export const LOCAL_COPILOT_BASE = 'http://127.0.0.1:1234/v1';
const PROBE_TIMEOUT_MS = 2500;

/**
 * Pick the brain to use from the ids the server listed. The fine-tuned
 * `revit-qwen3.5-9b` wins; any Qwen next; then instruct-tuned chat models; a
 * deterministic tie-break keeps two runs from answering differently.
 */
export function preferLocalModel(ids: string[]): string | null {
  const clean = ids.filter((id) => typeof id === 'string' && id.trim());
  if (!clean.length) return null;
  const rank = (id: string) => (/revit/i.test(id) ? 0 : /qwen/i.test(id) ? 1 : /instruct|chat/i.test(id) ? 2 : 3);
  return [...clean].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))[0];
}

/** Human-readable reason for a fetch failure — the real one, not a guess. */
export function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    const code = cause?.code || '';
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return `بی‌پاسخ ماند (بیش از ${PROBE_TIMEOUT_MS / 1000}s)`;
    if (code === 'ECONNREFUSED') return 'سرور LM Studio اجرا نشده (ECONNREFUSED)';
    if (code === 'ECONNRESET' || code === 'EPIPE') return `اتصال قطع شد (${code})`;
    if (code) return `${err.message} (${code})`;
    return err.message;
  }
  return String(err);
}


/** One chat turn for the voice relay — POST /chat/completions, bounded, never throws. */
export interface LocalChatResult {
  ok: boolean;
  text?: string;
  model?: string;
  error?: string;
  hint?: string;
  ms: number;
}

const CHAT_TIMEOUT_MS = 30_000;

/**
 * Send a formulation turn to the local brain (the relay's inner step).
 * A hung or missing LM Studio returns ok:false with the real reason — the
 * voice loop then falls back to a direct send (voice-relay-bridge skill).
 */
export async function localChat(
  baseUrl: string = LOCAL_COPILOT_BASE,
  messages: Array<{ role: string; content: string }> = [],
  opts: { model?: string; maxTokens?: number } = {},
): Promise<LocalChatResult> {
  const base = String(baseUrl || LOCAL_COPILOT_BASE).replace(/\/+$/, '');
  const started = Date.now();
  if (!messages.length) return { ok: false, error: 'empty messages', ms: 0 };
  try {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer lm-studio-local' },
      body: JSON.stringify({
        model: opts.model || 'local-model',
        messages,
        temperature: 0.3,
        max_tokens: opts.maxTokens ?? 600,
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} from local server`, ms: Date.now() - started };
    }
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> } ;
    const text = String(body?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) return { ok: false, error: 'local model returned an empty message', ms: Date.now() - started };
    return { ok: true, text, model: opts.model, ms: Date.now() - started };
  } catch (err) {
    const reason = describeFetchError(err);
    return {
      ok: false,
      error: reason,
      hint: 'LM Studio را باز کن و سرور محلی را روشن کن — یا Relay را خاموش کن تا پیام مستقیم برود.',
      ms: Date.now() - started,
    };
  }
}

/**
 * Probe the local OpenAI-compatible server. Never throws: every failure is
 * returned as ok:false + the measured reason.
 */
export async function localProbe(baseUrl: string = LOCAL_COPILOT_BASE): Promise<LocalProbeResult> {
  const base = String(baseUrl || LOCAL_COPILOT_BASE).replace(/\/+$/, '');
  const started = Date.now();
  const empty = (error: string, hint: string): LocalProbeResult =>
    ({ ok: false, baseUrl: base, models: [], model: null, error, hint, ms: Date.now() - started });
  try {
    const res = await fetch(base + '/models', {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!res.ok) {
      return empty(
        `سرور محلی پاسخ HTTP ${res.status} داد`,
        res.status === 401 || res.status === 403
          ? 'سرور محلی روی احراز هویت تنظیم شده — در LM Studio آن را خاموش کن.'
          : 'در LM Studio سرور محلی (Developer ▸ Local Server) را روشن کن.',
      );
    }
    const body = (await res.json()) as { data?: Array<{ id?: unknown }> };
    const ids = Array.isArray(body?.data) ? body.data.map((m) => String(m?.id ?? '')).filter(Boolean) : [];
    if (!ids.length) {
      return empty(
        'سرور محلی مدلی برنگرداند (GET /v1/models خالی بود)',
        'در LM Studio یک مدل را لود کن (پیشنهاد: revit-qwen3.5-9b).',
      );
    }
    return { ok: true, baseUrl: base, models: ids, model: preferLocalModel(ids), ms: Date.now() - started };
  } catch (err) {
    return empty(
      describeFetchError(err),
      'LM Studio باید باز باشد و سرور محلی روی پورت ۱۲۳۴ گوش دهد: lmstudio.ai — Developer ▸ Start Server.',
    );
  }
}
