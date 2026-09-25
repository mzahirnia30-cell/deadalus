// voice — STT (mic dictation) + TTS (the DAEDALUS voice) for the chat.
//
// v1.9 rewrite. The old file had two dead paths: Web Speech API (always
// `network` error inside packaged Electron — no Google key) and provider
// /audio/transcriptions (no configured provider had a working key). The single
// STT is now the LOCAL whisper service (main/stt.ts → python/stt_service.py,
// faster-whisper turbo on CUDA fp16, CPU int8 fallback). TTS is the DAEDALUS
// voice: edge-tts streamed through main/tts.ts, chunked so playback starts
// ~2s in; falls back to window.speechSynthesis only if the service fails,
// and says so. Every failure is surfaced honestly — never a fake transcript.
'use strict';

// ---- desktop bridge (typed loosely; the real types live in electron.d.ts) ----
interface DesktopBridge {
  sttStatus?: () => Promise<{ state: string; device: string | null; model: string; error?: string; vad?: string; vadModel?: string; vadError?: string }>;
  sttTranscribe?: (audio: { base64: string; mime?: string }, language?: string) => Promise<SttResultShape>;
  ttsSpeak?: (text: string, voice?: string) => Promise<{ ok: boolean; chunks?: number; error?: string; voice?: string }>;
  ttsStop?: () => Promise<{ ok: boolean }>;
  onTtsAudio?: (listener: (e: { seq: number; chunkSeq: number; b64: string }) => void) => () => void;
  /** Google voice (v1.13) — the optional second engine, key passed per call. */
  voiceEngineGet?: () => Promise<{ engine: 'local' | 'google'; engines: Array<{ id: string; label: string; note: string }> }>;
  voiceEngineSet?: (id: 'local' | 'google') => Promise<{ ok: boolean; engine?: string; error?: string }>;
  googleVoiceTranscribe?: (audio: { base64: string; mime?: string }, apiKey: string, language?: string) => Promise<SttResultShape>;
  googleVoiceTts?: (text: string, apiKey: string, voice?: string) => Promise<{ ok: boolean; audioB64?: string; mime?: string; model?: string; voice?: string; error?: string }>;
}
export interface SttResultShape {
  ok: boolean;
  text?: string;
  language?: string;
  duration_s?: number;
  stage?: string;
  error?: string;
  /** Local VAD (v1.11): 'on' when Silero gated the decode, else 'unavailable'. */
  vad?: string;
  trimmed?: boolean;
  /** Seconds of human speech the VAD actually found (null when no VAD ran). */
  speech_s?: number;
  speech_segments?: Array<[number, number]>;
  vad_error?: string;
}

function bridge(): DesktopBridge | null {
  const api: unknown = typeof window !== 'undefined' ? (window as unknown as { electronAPI?: unknown }).electronAPI : undefined;
  if (api && typeof api === 'object') return api as DesktopBridge;
  return null;
}

// ---- engine + key (v1.13) ------------------------------------------------------

export type VoiceEngine = 'local' | 'google';
let engineCache: VoiceEngine = 'local';

/** The engine the mic and the voice button use; local until main says otherwise. */
export function voiceEngine(): VoiceEngine {
  return engineCache;
}

export async function loadVoiceEngine(): Promise<VoiceEngine> {
  try {
    const r = await bridge()?.voiceEngineGet?.();
    engineCache = r?.engine === 'google' ? 'google' : 'local';
  } catch {
    engineCache = 'local';
  }
  return engineCache;
}

export async function setVoiceEngine(id: VoiceEngine): Promise<VoiceEngine> {
  try {
    await bridge()?.voiceEngineSet?.(id);
  } catch {
    /* main gone — the cache below still reflects what the user asked for */
  }
  engineCache = id;
  return engineCache;
}

/**
 * The Google key the voice engine may use: the SAME encrypted settings the chat
 * providers use, taking any key shaped like an AI Studio key (AIza…). Nothing is
 * invented — an empty string makes every Google call answer honestly.
 */
export async function googleVoiceKey(): Promise<string> {
  try {
    const raw = await window.electronAPI.getSettings();
    const providers = (raw as { aiProviders?: Array<{ apiKey?: unknown }> }).aiProviders || [];
    for (const p of providers) {
      const k = typeof p?.apiKey === 'string' ? p.apiKey.trim() : '';
      if (/^AIza[0-9A-Za-z_-]{20,}$/.test(k)) return k;
    }
    return '';
  } catch {
    return '';
  }
}

export interface SttHandle {
  stop: () => void;
}

export interface SttCallbacks {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export type RecordingState = 'idle' | 'recording' | 'transcribing';

// ---- Recording → local whisper ------------------------------------------------

export interface RecordToWhisperDeps {
  language?: string; // 'fa' | 'en' | undefined (undefined = whisper auto-detect)
  /** Conversation mode: stop on your own so hands-free needs no second click. */
  autoStop?: { silenceMs?: number; maxMs?: number };
}

/**
 * Record the mic with MediaRecorder, then send the blob to the local whisper
 * service. `onPartial` fires once as the honest "transcribing" state between
 * stop and result — whisper is a batch decoder, we do not fake live partials.
 */
export async function recordToWhisper(deps: RecordToWhisperDeps, cb: SttCallbacks): Promise<SttHandle> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg =
      name === 'NotAllowedError'
        ? 'دسترسی میکروفون داده نشد (NotAllowedError). پنجرهٔ مجوز ویندوز را تأیید کن.'
        : name === 'NotFoundError'
          ? 'میکروفونی پیدا نشد (NotFoundError).'
          : 'میکروفون در دسترس نیست: ' + (err instanceof Error ? err.message : 'unknown');
    cb.onError(msg);
    throw err;
  }
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  rec.start(250);
  let stopped = false;
  let silenceTimer: ReturnType<typeof setInterval> | null = null;
  let analysisCtx: AudioContext | null = null;

  const finish = async () => {
    try { stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try {
      if (!chunks.length) {
        cb.onError('صدایی ضبط نشد — بعد از فشردن میک حرف بزن.');
        cb.onEnd();
        return;
      }
      const blob = new Blob(chunks, { type: mime });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      const STEP = 0x8000; // chunked btoa — large clips crash the naive loop
      for (let i = 0; i < buf.length; i += STEP) {
        binary += String.fromCharCode(...Array.from(buf.subarray(i, i + STEP)));
      }
      const base64 = btoa(binary);
      const api = bridge();
      const useGoogle = engineCache === 'google' && !!api?.googleVoiceTranscribe;
      const local = api?.sttTranscribe;
      if (!useGoogle && !local) {
        cb.onError('سرویس رونویسی محلی در دسترس نیست (bridge ندارد sttTranscribe).');
        cb.onEnd();
        return;
      }
      cb.onPartial('در حال رونویسی…');
      const out: SttResultShape = useGoogle
        ? await api!.googleVoiceTranscribe!({ base64, mime }, await googleVoiceKey(), deps.language)
        : await local!({ base64, mime }, deps.language);
      if (out.ok && out.text && out.text.trim()) {
        cb.onFinal(out.text.trim());
      } else if (out.ok) {
        cb.onError('رونویسی خالی برگشت — احتمالاً صدای واضحی ثبت نشد.');
      } else {
        const stage = out.stage || 'transcribe';
        // stage "vad" is the local Silero gate answering honestly: no human
        // speech in the clip, so nothing was decoded (no invented transcript).
        const hint =
          stage === 'vad'
            ? 'میکروفون صدا گرفت ولی گفتارِ انسانی در آن نبود — بلندتر و نزدیکتر بگو.'
            : stage === 'loading' || /download/i.test(out.error || '')
              ? 'مدل whisper هنوز در حال دانلود/بارگذاری است (بار اول ~۱.۶GB). دوباره تلاش کن.'
              : /HTTP 429/.test(out.error || '')
                ? 'سهمیه Google در این لحظه پاسخ نمی‌دهد (۴۲۹) — کمی بعد یا موتور محلی را انتخاب کن.'
                : /HTTP 403/.test(out.error || '')
                  ? 'کلید Google برای این مدل صوتی مجوز ندارد (۴۰۳) — در AI Studio دسترسی مدل را بررسی کن.'
                  : '';
        cb.onError([out.error || 'رونویسی ناموفق بود.', hint].filter(Boolean).join(' '));
      }
    } catch (err) {
      cb.onError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      if (silenceTimer) { clearInterval(silenceTimer); silenceTimer = null; }
      if (analysisCtx) { try { analysisCtx.close(); } catch { /* already */ } analysisCtx = null; }
      cb.onEnd();
    }
  };

  const stopRecording = () => {
    if (stopped) return;
    stopped = true;
    rec.onstop = () => void finish();
    try { rec.stop(); } catch { /* already stopped */ }
  };

  // Conversation mode ends recording on its own: a Web Audio RMS watcher on an
  // INTERVAL (not rAF — it must run while the window is unfocused): stop
  // `silenceMs` after speech goes quiet, hard cap at `maxMs` when nobody talks.
  if (deps.autoStop) {
    try {
      const AC2 = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      analysisCtx = new AC2();
      const actx = analysisCtx;
      const srcNode = actx.createMediaStreamSource(stream);
      const analyser = actx.createAnalyser();
      analyser.fftSize = 512;
      srcNode.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const silenceMs = deps.autoStop.silenceMs ?? 1600;
      const maxMs = deps.autoStop.maxMs ?? 45_000;
      const startedAt = Date.now();
      let voiced = false;
      let quietSince = 0;
      silenceTimer = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) { const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        const now = Date.now();
        if (rms > 0.02) { voiced = true; quietSince = 0; } else if (voiced && !quietSince) { quietSince = now; }
        const heard = voiced && quietSince > 0 && now - quietSince >= silenceMs;
        if (heard || now - startedAt >= maxMs) {
          if (silenceTimer) clearInterval(silenceTimer);
          silenceTimer = null;
          stopRecording();
        }
      }, 100);
    } catch { /* analysis unavailable → manual stop stays the fallback */ }
  }

  return { stop: stopRecording };
}

// ---- TTS: the DAEDALUS voice ---------------------------------------------------

export type TtsEngine = 'daedalus' | 'system';

let voicesCache: SpeechSynthesisVoice[] = [];
let voicesHooked = false;

function hookVoicesChanged(): void {
  if (voicesHooked || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  voicesHooked = true;
  const grab = () => { voicesCache = window.speechSynthesis.getVoices(); };
  grab(); // first read — usually empty on Windows
  window.speechSynthesis.addEventListener?.('voiceschanged', grab);
  // Windows populates voices late and sometimes without firing the event; poll briefly.
  let tries = 0;
  const t = setInterval(() => {
    grab();
    if (voicesCache.length || ++tries > 20) clearInterval(t);
  }, 250);
}

function pickVoice(lang: 'fa' | 'en'): SpeechSynthesisVoice | null {
  hookVoicesChanged();
  const voices = voicesCache.length ? voicesCache : window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const prefix = lang === 'fa' ? 'fa' : 'en';
  return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix)) || null;
}

/** Clean markdown so speech stays natural. */
export function speechText(text: string, max = 3000): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[#*_>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export interface SpeakHandle {
  engine: TtsEngine;
  ok: boolean;
  error?: string;
  stop: () => void;
}

let fallbackEngine = false;
let fallbackNotice: string | null = null;
export function consumeTtsFallback(): { engine: TtsEngine; notice: string | null } {
  const out = { engine: (fallbackEngine ? 'system' : 'daedalus') as TtsEngine, notice: fallbackNotice };
  fallbackEngine = false;
  fallbackNotice = null;
  return out;
}

function speakSystem(clean: string, lang: 'fa' | 'en'): { ok: boolean; stop: () => void } {
  if (!('speechSynthesis' in window)) return { ok: false, stop: () => {} };
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = lang === 'fa' ? 'fa-IR' : 'en-US';
  const v = pickVoice(lang);
  if (v) u.voice = v;
  u.rate = 1;
  window.speechSynthesis.speak(u);
  return { ok: true, stop: () => window.speechSynthesis.cancel() };
}

/**
 * Speak as DAEDALUS. Primary: the edge-tts voice streamed from the main
 * process. Fallback: window.speechSynthesis (reported honestly as engine
 * 'system'). Returns immediately; playback continues in the background.
 */
export function speak(text: string, lang: 'fa' | 'en' = 'fa'): SpeakHandle {
  const clean = speechText(text);
  if (!clean) return { engine: 'daedalus', ok: false, error: 'متن خالی است', stop: () => {} };

  const api = bridge();
  if (engineCache === 'google' && api?.googleVoiceTts) {
    // Google answers with one whole 24 kHz WAV (no stream), so playback starts
    // after synthesis; the same player decodes it. A failure is reported and the
    // OS voice is the honest fallback — never silence mislabelled as success.
    const tts = api.googleVoiceTts;
    let stopped = false;
    lastSynthesis = (async () => {
      const res = await tts(clean, await googleVoiceKey(), lang === 'fa' ? 'Kore' : 'Puck');
      if (res.ok && res.audioB64) {
        if (!stopped) playChunk(res.audioB64);
        return { ok: true };
      }
      if (!res.ok) {
        fallbackNotice = res.error || 'صدای Google پاسخ نداد؛ صدای سیستم.';
        fallbackEngine = true;
        if (!stopped) speakSystem(clean, lang);
      }
      return { ok: false };
    })();
    return {
      engine: 'daedalus',
      ok: true,
      stop: () => {
        stopped = true;
        stopPlayback();
      },
    };
  }

  if (api?.ttsSpeak && api.onTtsAudio) {
    const mySeqRef: { seq: number | null } = { seq: null };
    let stopped = false;
    const off = api.onTtsAudio((e) => {
      if (stopped) return;
      if (mySeqRef.seq === null) mySeqRef.seq = e.seq;
      else if (mySeqRef.seq !== e.seq) return; // stale events from an older utterance
      playChunk(e.b64);
    });
    const ttsSpeak = api.ttsSpeak; // captured: narrowing does not survive closures
    lastSynthesis = new Promise((resolveSynth) => {
      void ttsSpeak(clean, lang).then((res) => {
        if (!res.ok && !stopped) {
          // Service failed → honest fallback to the OS voice, not silence.
          fallbackNotice = res.error || 'سرویس صدای ددالوس پاسخ نداد؛ صدای سیستم.';
          fallbackEngine = true;
          speakSystem(clean, lang);
        }
        setTimeout(off, 1500); // let trailing audio events drain, then unsubscribe
        resolveSynth({ ok: !!res.ok });
      }, () => resolveSynth({ ok: false }));
    });
    return {
      engine: 'daedalus',
      ok: true,
      stop: () => {
        stopped = true;
        off();
        stopPlayback();
        void api.ttsStop?.();
      },
    };
  }
  lastSynthesis = Promise.resolve({ ok: false });
  fallbackNotice = 'سرویس صدای ددالوس در دسترس نیست؛ صدای سیستم.';
  fallbackEngine = true;
  const fb = speakSystem(clean, lang);
  return { engine: 'system', ok: fb.ok, error: fallbackNotice, stop: fb.stop };
}

// ---- audio chunk playback (streamed edge-tts mp3) -------------------------------

let audioCtx: AudioContext | null = null;
let decodeQueue: Promise<void> = Promise.resolve();
// Conversation pacing — when is the room ACTUALLY quiet?
let lastChunkAt = 0; // ms epoch of the newest TTS chunk
let playbackEndsAt = 0; // audioCtx timeline where queued playback finishes
let lastSynthesis: Promise<{ ok: boolean }> = Promise.resolve({ ok: true });

function ctx(): AudioContext {
  if (!audioCtx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  return audioCtx;
}

/** Decode + play one base64 mp3 chunk; chunks are serialized to stay in order. */
export function playChunk(b64: string): void {
  lastChunkAt = Date.now();
  decodeQueue = decodeQueue.then(async () => {
    try {
      const bin = atob(b64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const decoded = await ctx().decodeAudioData(buf.buffer);
      const src = ctx().createBufferSource();
      src.buffer = decoded;
      src.connect(ctx().destination);
      src.start();
      playbackEndsAt = Math.max(playbackEndsAt, ctx().currentTime + (decoded.duration || 0));
    } catch {
      /* undecodable chunk — skip it, the rest of the stream continues */
    }
  });
}

export function stopSpeaking(): void {
  stopPlayback();
}

export function stopPlayback(): void {
  decodeQueue = Promise.resolve();
  lastChunkAt = 0;
  playbackEndsAt = 0;
  if (audioCtx) {
    try { audioCtx.close(); } catch { /* already closed */ }
    audioCtx = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

// ---- conversation loop: know when DAEDALUS has REALLY finished -----------
export interface SpeakDone { ok: boolean; engine: TtsEngine; error?: string }

/**
 * Speak `text` and resolve only when playback has actually ended: synthesis
 * settled, no new chunks arrived for 900ms, and the audio timeline passed the
 * last sample (or the OS voice stopped — honest engine reporting either way).
 * This is what lets voice-conversation re-arm the mic at the right moment
 * instead of guessing. A 180s deadline resolves ok:false with the reason —
 * the loop never hangs silently.
 */
export function speakUntilDone(text: string, lang: 'fa' | 'en' = 'fa'): Promise<SpeakDone> {
  const clean = speechText(text);
  if (!clean) return Promise.resolve({ ok: false, engine: 'daedalus', error: 'empty text' });
  const started = Date.now();
  const deadline = started + 180_000;
  const handle = speak(text, lang);
  if (!handle.ok) return Promise.resolve({ ok: false, engine: handle.engine, error: handle.error });
  const systemBusy = () =>
    typeof window !== 'undefined' && 'speechSynthesis' in window &&
    (window.speechSynthesis.speaking || window.speechSynthesis.pending);
  return new Promise((resolve) => {
    const tick = () => {
      if (Date.now() > deadline) {
        resolve({ ok: false, engine: handle.engine, error: 'playback deadline reached (180s)' });
        return;
      }
      void lastSynthesis.then((synth) => {
        if (!synth.ok) {
          // edge-tts failed → the OS voice took over; watch speechSynthesis.
          if (Date.now() - started > 900 && !systemBusy()) {
            resolve({ ok: true, engine: 'system', error: fallbackNotice || 'system voice used' });
            return;
          }
          setTimeout(tick, 250);
          return;
        }
        const quiet = Date.now() - lastChunkAt > 900;
        const timelineDone = !audioCtx || audioCtx.state === 'closed'
          ? quiet
          : audioCtx.currentTime >= playbackEndsAt - 0.05;
        if (quiet && timelineDone && Date.now() - started > 900) {
          resolve({ ok: true, engine: 'daedalus' });
          return;
        }
        setTimeout(tick, 250);
      }, () => { setTimeout(tick, 500); });
    };
    setTimeout(tick, 350);
  });
}
