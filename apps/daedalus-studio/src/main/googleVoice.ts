// googleVoice.ts — Google (Gemini API) voice: a SECOND, optional engine beside the
// local ones. Local whisper (main/stt.ts) and edge-tts (main/tts.ts) stay the
// defaults, because they need no key and no network; this module is what a Google
// AI Studio key turns on.
//
// Honesty rules encoded here, because a voice surface is the easiest place to ship
// fake success:
//   · a missing or malformed key is reported before any request is made,
//   · every HTTP failure is surfaced with its REAL status and Google's own message
//     (429 quota, 403 API-not-enabled, 404 unknown model) — never a paraphrase,
//   · eligibility is answered by Google's own free `models` list for that key, not
//     by us: the app may not claim "free tier covers this" without seeing it,
//   · no audio in → no transcript out; an empty candidate is an error.
'use strict';

export const GOOGLE_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Dedicated speech-to-text model (audio in, text out). */
export const GOOGLE_STT_MODEL = 'gemini-3.5-transcribe';

/** Text-to-speech models, best first. Both answer with 24 kHz WAV audio. */
export const GOOGLE_TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];

/** Prebuilt TTS voices that speak Persian well enough to be useful. */
export const GOOGLE_TTS_VOICES = ['Kore', 'Puck', 'Aoede', 'Charon'];

/** Google AI Studio keys all start with `AIza`; anything else is a paste mistake. */
export function looksLikeGoogleKey(k: unknown): boolean {
  return typeof k === 'string' && /^AIza[0-9A-Za-z_-]{20,}$/.test(k.trim());
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}
export interface FetchLike {
  (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<FetchResponseLike>;
}

interface GoogleErrorBody { error?: { message?: string; status?: string; code?: number } }

/** Google's own words, prefixed with the real status code. */
export function googleErrorText(status: number, body: string): string {
  let msg = '';
  try {
    const parsed = JSON.parse(body) as GoogleErrorBody;
    msg = parsed?.error?.message || '';
  } catch {
    msg = body || '';
  }
  const clean = msg.replace(/\s+/g, ' ').trim().slice(0, 400);
  return 'Google answered HTTP ' + status + ': ' + (clean || 'no message in the response');
}

/** First text part of the first candidate — the only success shape STT has. */
export function extractText(body: string): string {
  try {
    const parsed = JSON.parse(body) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      promptFeedback?: { blockReason?: string };
    };
    const parts = parsed?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p?.text || '').join('').trim();
    if (!text && parsed?.promptFeedback?.blockReason) {
      return '';
    }
    return text;
  } catch {
    return '';
  }
}

/** The inline audio part of the first candidate (TTS answers with audio/wav). */
export function extractAudio(body: string): { data: string; mime: string } | null {
  try {
    const parsed = JSON.parse(body) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
    };
    const parts = parsed?.candidates?.[0]?.content?.parts || [];
    for (const p of parts) {
      const d = p?.inlineData?.data;
      if (typeof d === 'string' && d.length > 0) return { data: d, mime: p?.inlineData?.mimeType || 'audio/wav' };
    }
    return null;
  } catch {
    return null;
  }
}

/** `models/gemini-…` → `gemini-…`, for the key's own model list. */
export function parseModelNames(body: string): string[] {
  try {
    const parsed = JSON.parse(body) as { models?: Array<{ name?: string }> };
    return (parsed?.models || [])
      .map((m) => String(m?.name || '').replace(/^models\//, ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function defaultFetch(): FetchLike {
  return fetch as unknown as FetchLike;
}

export interface GoogleSttResult {
  ok: boolean;
  text?: string;
  model?: string;
  ms?: number;
  status?: number;
  error?: string;
}

/**
 * Transcribe audio with the dedicated STT model (`generateContent`, audio in,
 * text out). The language hint is a hint only — the model auto-detects, and
 * `fa` is one of the supported languages.
 */
export async function googleTranscribe(opts: {
  apiKey: string;
  base64: string;
  mime?: string;
  language?: string;
  model?: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleSttResult> {
  const key = typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '';
  const model = opts.model || GOOGLE_STT_MODEL;
  if (!looksLikeGoogleKey(key)) {
    return { ok: false, model, error: 'no Google API key (an AI Studio key starts with AIza…)' };
  }
  if (typeof opts.base64 !== 'string' || !opts.base64) {
    return { ok: false, model, error: 'empty audio — nothing to transcribe' };
  }
  const url = GOOGLE_API_BASE + '/models/' + model + ':generateContent?key=' + encodeURIComponent(key);
  const body = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text:
              'Transcribe this audio verbatim. Return only the transcript text, no notes, no quotes.' +
              (opts.language ? ' The speaker is likely speaking: ' + opts.language + '.' : ''),
          },
          { inlineData: { mimeType: opts.mime || 'audio/webm', data: opts.base64 } },
        ],
      },
    ],
  });
  const started = Date.now();
  try {
    const res = await (opts.fetchImpl || defaultFetch())(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const raw = await res.text();
    if (!res.ok) return { ok: false, model, status: res.status, error: googleErrorText(res.status, raw) };
    const text = extractText(raw);
    if (!text) return { ok: false, model, status: res.status, error: 'Google returned no transcript for that audio' };
    return { ok: true, text, model, ms: Date.now() - started, status: res.status };
  } catch (e) {
    return { ok: false, model, error: 'Google request failed: ' + (e instanceof Error ? e.message : String(e)) };
  }
}

export interface GoogleTtsResult {
  ok: boolean;
  audioB64?: string;
  mime?: string;
  model?: string;
  voice?: string;
  ms?: number;
  status?: number;
  error?: string;
}

/** Speak text with a Gemini TTS model; the answer is 24 kHz WAV inlineData. */
export async function googleTts(opts: {
  apiKey: string;
  text: string;
  voice?: string;
  model?: string;
  fetchImpl?: FetchLike;
}): Promise<GoogleTtsResult> {
  const key = typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '';
  const model = opts.model || GOOGLE_TTS_MODELS[0];
  const voice = opts.voice || GOOGLE_TTS_VOICES[0];
  if (!looksLikeGoogleKey(key)) {
    return { ok: false, model, voice, error: 'no Google API key (an AI Studio key starts with AIza…)' };
  }
  const text = String(opts.text || '').trim();
  if (!text) return { ok: false, model, voice, error: 'nothing to speak (empty text)' };
  const url = GOOGLE_API_BASE + '/models/' + model + ':generateContent?key=' + encodeURIComponent(key);
  const body = JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  const started = Date.now();
  try {
    const res = await (opts.fetchImpl || defaultFetch())(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const raw = await res.text();
    if (!res.ok) return { ok: false, model, voice, status: res.status, error: googleErrorText(res.status, raw) };
    const audio = extractAudio(raw);
    if (!audio) {
      return { ok: false, model, voice, status: res.status, error: 'Google answered with text but no audio for that request' };
    }
    return { ok: true, audioB64: audio.data, mime: audio.mime, model, voice, ms: Date.now() - started, status: res.status };
  } catch (e) {
    return { ok: false, model, voice, error: 'Google request failed: ' + (e instanceof Error ? e.message : String(e)) };
  }
}

export interface GoogleVoiceStatus {
  ok: boolean;
  configured: boolean;
  keyShape: boolean;
  stt: { model: string; available: boolean };
  tts: Array<{ model: string; available: boolean }>;
  models?: number;
  status?: number;
  error?: string;
}

/**
 * Is this key actually allowed to use the voice models? Answered by Google: the
 * `models` list call is free and key-scoped, so no quota is spent and no claim is
 * invented. A 403/429 here is shown to the user exactly as Google sent it, which
 * is the only way "is the free tier enough" can be answered honestly.
 */
export async function googleVoiceStatus(opts: { apiKey: string; fetchImpl?: FetchLike }): Promise<GoogleVoiceStatus> {
  const key = typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '';
  const skeleton: GoogleVoiceStatus = {
    ok: false,
    configured: false,
    keyShape: looksLikeGoogleKey(key),
    stt: { model: GOOGLE_STT_MODEL, available: false },
    tts: GOOGLE_TTS_MODELS.map((m) => ({ model: m, available: false })),
  };
  if (!skeleton.keyShape) {
    return { ...skeleton, error: 'no Google API key found in settings (an AI Studio key starts with AIza…)' };
  }
  const url = GOOGLE_API_BASE + '/models?pageSize=200&key=' + encodeURIComponent(key);
  try {
    const res = await (opts.fetchImpl || defaultFetch())(url, { method: 'GET' });
    const raw = await res.text();
    if (!res.ok) return { ...skeleton, status: res.status, error: googleErrorText(res.status, raw) };
    const names = parseModelNames(raw);
    const has = (m: string) => names.includes(m);
    return {
      ok: true,
      configured: true,
      keyShape: true,
      stt: { model: GOOGLE_STT_MODEL, available: has(GOOGLE_STT_MODEL) },
      tts: GOOGLE_TTS_MODELS.map((m) => ({ model: m, available: has(m) })),
      models: names.length,
      status: res.status,
    };
  } catch (e) {
    return { ...skeleton, error: 'Google request failed: ' + (e instanceof Error ? e.message : String(e)) };
  }
}



