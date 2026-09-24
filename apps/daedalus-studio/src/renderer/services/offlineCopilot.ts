// offlineCopilot.ts — the OFFLINE co-pilot (v1.11).
//
// When the network dies, the only brain left is the local OpenAI-compatible
// server (LM Studio on 127.0.0.1:1234 — this machine hosts the Qwen 3.5 9B we
// fine-tuned for Revit work). Two rules shape this file:
//
//   1. The co-pilot is used only when the SERVER SAYS it is there. The probe
//      runs in the main process and returns what /v1/models actually answered;
//      a refusal, a timeout or an empty model list is reported as such. There is
//      no optimistic "assume localhost works" path.
//   2. Only a TRANSPORT failure (refused / no route / reset / connect timeout)
//      may trigger the switch. An HTTP 401/404/429, a "model_not_found" or a
//      rate limit is a real provider answer — retrying that on the local brain
//      would silently mask an auth or configuration error.
'use strict';
import type { LocalProbeShape, ProviderConfig } from '../types/electron';

/** LM Studio's default local API root (OpenAI-compatible). */
export const LOCAL_COPILOT_BASE = 'http://127.0.0.1:1234/v1';

/**
 * Where the local brain is expected. 1234 is LM Studio's default; 1235 is the
 * alternate. This machine is the reason the list exists: a Windows service
 * (svchost) listens on 0.0.0.0:1234 and never answers HTTP, so a probe there
 * times out while LM Studio answers happily on 1235. The app must find a server
 * that IS there — and always report which address answered.
 */
export const LOCAL_COPILOT_BASES = [LOCAL_COPILOT_BASE, 'http://127.0.0.1:1235/v1'];

export interface ProbeAttempt { baseUrl: string; error?: string }

export interface LocalCopilotSettings {
  /** false = the user switched it off. Unset = auto (used when reachable). */
  enabled?: boolean;
  /** Preferred model id; the probe's own pick is used when unset/unknown. */
  model?: string;
  /** Override when LM Studio listens elsewhere. */
  baseUrl?: string;
}

interface LocalBridge {
  localProbe?: (baseUrl?: string) => Promise<LocalProbeShape>;
}

function bridge(): LocalBridge | null {
  const api: unknown = typeof window !== 'undefined' ? (window as unknown as { electronAPI?: unknown }).electronAPI : undefined;
  if (api && typeof api === 'object') return api as LocalBridge;
  return null;
}

const CACHE_MS = 10_000;
let cache: { at: number; result: LocalProbeShape } | null = null;

/**
 * Is the local brain really there? Never throws; every failure comes back as
 * ok:false with the measured reason (and what to do about it).
 *
 * Without an explicit baseUrl the candidate list is tried in order (1234 then
 * 1235 — see LOCAL_COPILOT_BASES). Whichever address answers wins, and its
 * baseUrl is kept in the result so the caller dials back exactly that one.
 * With no address answering, the result carries every attempt so the UI can
 * say what was tried instead of only "not found".
 */
export async function probeOfflineCopilot(opts: { force?: boolean; baseUrl?: string } = {}): Promise<LocalProbeShape> {
  const api = bridge();
  if (!api?.localProbe) {
    return {
      ok: false, baseUrl: opts.baseUrl || LOCAL_COPILOT_BASE, models: [], model: null, ms: 0,
      error: 'این نسخهٔ دسکتاپ bridge دستیار آفلاین را ندارد (localProbe نیست).',
    };
  }
  const bases = opts.baseUrl ? [opts.baseUrl] : LOCAL_COPILOT_BASES;
  if (!opts.force && cache && Date.now() - cache.at < CACHE_MS && bases.includes(cache.result.baseUrl)) return cache.result;

  const attempts: ProbeAttempt[] = [];
  let last: LocalProbeShape | null = null;
  const started = Date.now();
  for (const base of bases) {
    try {
      const result = await api.localProbe(base);
      if (result?.ok) {
        const cached = attempts.length ? { ...result, attempts } : result;
        cache = { at: Date.now(), result: cached };
        return cached;
      }
      last = result;
      attempts.push({ baseUrl: base, error: result?.error || 'بدون پاسخ' });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      last = { ok: false, baseUrl: base, models: [], model: null, error, ms: 0 };
      attempts.push({ baseUrl: base, error });
    }
  }
  const failure: LocalProbeShape = {
    ok: false,
    baseUrl: bases[0],
    models: [],
    model: null,
    error: last?.error || 'سرور محلی پاسخی نداد',
    hint: last?.hint || 'LM Studio را باز کن و سرور محلی را روشن کن؛ اگر روی پورت دیگری است، آدرس را در همین بخش وارد کن.',
    ms: Date.now() - started,
    attempts,
  };
  cache = { at: Date.now(), result: failure };
  return failure;
}

/** Drop the probe cache (used after the user changes the setting). */
export function resetOfflineCopilotCache(): void {
  cache = null;
}

/**
 * Provider config for the local brain.
 *
 * The non-empty apiKey is DELIBERATE: main/ai.ts's keyless rescue reroutes a
 * KEYLESS provider to the cloud free gateway when an error matches 401/404/
 * model_not_found/429… so an empty key here would let a wrong local model id
 * silently fall back to the internet — the exact opposite of an offline
 * co-pilot. LM Studio ignores the header.
 */
export function offlineCopilotProvider(model: string, baseUrl: string = LOCAL_COPILOT_BASE): ProviderConfig {
  return {
    type: 'openai',
    baseUrl: String(baseUrl || LOCAL_COPILOT_BASE).replace(/\/+$/, ''),
    apiKey: 'lm-studio-local',
    model,
  };
}

/**
 * Transport-level failure detector. Returns false for every real HTTP answer —
 * those must surface as themselves (see rule 2 at the top).
 */
const TRANSPORT = /ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|ENETUNREACH|EHOSTUNREACH|socket hang up|fetch failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|network ?error/i;
const REAL_ANSWER = /model_not_found|model must be one of|invalid.{0,12}key|unauthorized|forbidden|rate.?limit|quota|too many requests|paid_model|need to sign in|\b(401|403|404|422|429)\b/i;

export function isNetworkError(message: string): boolean {
  const m = String(message || '');
  if (!m) return false;
  if (REAL_ANSWER.test(m)) return false;
  return TRANSPORT.test(m);
}

/** The provider to fall back to, or null when there is no local brain. */
export async function offlineFallbackFor(message: string, settings?: LocalCopilotSettings): Promise<ProviderConfig | null> {
  if (!isNetworkError(message)) return null;
  const cfg = settings || {};
  if (cfg.enabled === false) return null; // explicitly switched off
  const probe = await probeOfflineCopilot({ force: true, ...(cfg.baseUrl ? { baseUrl: cfg.baseUrl } : {}) });
  if (!probe.ok) return null;
  const models = probe.models || [];
  const wanted = cfg.model && models.includes(cfg.model) ? cfg.model : probe.model;
  if (!wanted) return null;
  return offlineCopilotProvider(wanted, probe.baseUrl);
}

/** A one-line, truthful label for the process panel and the message footer. */
export function offlineSwitchNote(provider: ProviderConfig, reason: string): string {
  return `🌐 اتصال به مدل ابری ممکن نشد (${reason}) → 💻 دستیار آفلاین محلی: ${provider.model} @ ${provider.baseUrl}`;
}
