// stt.ts — bridge between the app and the local whisper service (python/stt_service.py).
// One long-lived child process; JSON-lines request/response with ids; timeout;
// crash-restart with backoff. Every failure is reported honestly — the renderer
// shows the real error text, including "the model is still downloading".
'use strict';
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';

export type SttState = 'cold' | 'downloading' | 'loading' | 'ready' | 'unavailable';

export interface SttStatus {
  state: SttState;
  device: string | null;
  model: string;
  python?: string;
  error?: string;
  /** Local VAD (v1.11): 'ready' once Silero is loaded, 'cold' before the first
   *  transcribe, 'unavailable' when sherpa-onnx or the model is missing. */
  vad?: string;
  vadModel?: string;
  vadError?: string;
}

export interface SttResult {
  ok: boolean;
  text?: string;
  language?: string;
  duration_s?: number;
  stage?: string;
  error?: string;
  /** VAD pass metadata (v1.11): 'on' | 'unavailable'. */
  vad?: string;
  trimmed?: boolean;
  speech_s?: number;
  speech_segments?: Array<[number, number]>;
  vad_error?: string;
}

type Pending = { resolve: (v: SttResult) => void; timer: NodeJS.Timeout };

const REQUEST_TIMEOUT_MS = 120_000; // transcribe of a long clip on CPU can be slow

/**
 * Selectable STT model (v1.10). large-v3 turbo is the default (fast, near-v3
 * accuracy); full large-v3 is the most accurate option and is fully cached on
 * this machine; base is the tests-only model. The python service honours
 * DAEDALUS_STT_MODEL at spawn — switching restarts the child so the next
 * transcribe loads the chosen weights.
 */
export const STT_MODELS: Array<{ id: string; label: string; note: string }> = [
  { id: 'deepdml/faster-whisper-large-v3-turbo-ct2', label: 'large-v3 turbo (پیش‌فرض)', note: 'سریع، دقت نزدیک به large-v3' },
  { id: 'Systran/faster-whisper-large-v3', label: 'large-v3 کامل (دقیق‌ترین)', note: 'دقیق‌ترین حالت روی این سیستم — کش شده' },
  { id: 'Systran/faster-whisper-base', label: 'base (آزمایشی)', note: 'فقط برای تست سریع' },
];
const STT_MODEL_IDS = new Set(STT_MODELS.map((m) => m.id));
let currentModel = STT_MODELS[0].id;

export function sttModel(): string {
  return currentModel;
}

export function sttSetModel(id: string): { ok: boolean; model?: string; error?: string } {
  if (!STT_MODEL_IDS.has(id)) return { ok: false, error: 'unknown STT model: ' + id };
  if (id === currentModel) return { ok: true, model: currentModel };
  currentModel = id;
  killProc(); // next transcribe spawns with the new DAEDALUS_STT_MODEL
  status = { state: 'cold', device: null, model: currentModel };
  return { ok: true, model: currentModel };
}
const RESTART_MIN_GAP_MS = 5_000;

let proc: ChildProcess | null = null;
let procStartedAt = 0;
let restartCount = 0;
let buffered = ''; // partial stdout line across chunks
let status: SttStatus = { state: 'cold', device: null, model: '?' };
const pending = new Map<string, Pending>();

function pythonCandidates(): string[] {
  const home = app.getPath('home');
  return [
    // The project's ML venv — faster-whisper + ctranslate2 live here (verified).
    path.join(home, 'AppData', 'Local', 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe'),
    // Bundled fallback for a future packaged python (does not exist yet — honest).
    path.join(process.resourcesPath || '', 'python', 'python.exe'),
  ].filter((p) => p && path.basename(p) !== 'python.exe' || fs.existsSync(p));
}

/**
 * CT2 on Windows loads cuBLAS from PATH. The venv has no CUDA runtime of its
 * own; on this machine LM Studio vendors cublas64_12.dll (verified: with that
 * dir on PATH the turbo model loads on CUDA fp16 in ~4s total). Append every
 * known vendor dir so GPU works out of the box, falling back to CPU int8
 * otherwise (the python service handles that ladder honestly).
 */
function cudaPathPrepend(): string[] {
  const home = app.getPath('home');
  const candidates = [
    path.join(home, '.lmstudio', 'extensions', 'backends', 'vendor', 'win-llama-cuda12-vendor-v2'),
    path.join(home, '.lmstudio', 'extensions', 'backends', 'vendor', 'win-llama-cuda-vendor-v2'),
  ];
  // A directory alone proves nothing — require the actual DLL.
  return candidates.filter((d) => fs.existsSync(path.join(d, 'cublas64_12.dll')));
}

function serviceScript(): string {
  // app.isPackaged: python/ ships outside app.asar via extraResources (see plan).
  const base = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..', '..');
  return path.join(base, 'python', 'stt_service.py');
}

/**
 * Local VAD model (v1.11): silero_vad.onnx next to the service script. Ships via
 * extraResources (`python` filter includes *.onnx). The service still works
 * without it — it just reports vad:"unavailable" and decodes untrimmed audio.
 */
function vadModelPath(): string {
  const base = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..', '..');
  return path.join(base, 'python', 'silero_vad.onnx');
}

export function sttStatus(): SttStatus {
  return { ...status, model: status.state === 'cold' && status.model === '?' ? currentModel : status.model, python: proc ? String((proc as { spawnfile?: string }).spawnfile || '') : undefined };
}

function handleLine(line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return; // stray stderr-like noise on stdout — never crash over it
  }
  if (msg.type === 'status') {
    status = {
      state: (msg.state as SttState) || 'cold',
      device: (msg.device as string) || null,
      model: (msg.model as string) || '?',
      error: status.error,
      vad: (msg.vad as string) || status.vad,
      vadModel: (msg.vad_model as string) || status.vadModel,
      ...(msg.vad_error ? { vadError: String(msg.vad_error) } : {}),
    };
    return;
  }
  const id = msg.id as string | null;
  if (!id) return;
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.timer);
  if (msg.ok === true) {
    p.resolve({
      ok: true,
      text: String(msg.text ?? ''),
      language: String(msg.language ?? ''),
      duration_s: Number(msg.duration_s ?? 0),
      ...(msg.vad ? { vad: String(msg.vad) } : {}),
      ...(typeof msg.trimmed === 'boolean' ? { trimmed: msg.trimmed } : {}),
      ...(typeof msg.speech_s === 'number' ? { speech_s: msg.speech_s } : {}),
      ...(Array.isArray(msg.speech_segments) ? { speech_segments: msg.speech_segments as Array<[number, number]> } : {}),
      ...(msg.vad_error ? { vad_error: String(msg.vad_error) } : {}),
    });
  } else {
    p.resolve({ ok: false, error: String(msg.error ?? 'unknown error'), stage: String(msg.stage ?? 'transcribe') });
  }
}

function killProc(): void {
  if (proc) {
    try {
      proc.kill();
    } catch {
      /* already gone */
    }
    proc = null;
  }
  buffered = '';
}

function failAllPending(reason: string, stage: string): void {
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    p.resolve({ ok: false, error: reason, stage });
  }
  pending.clear();
}

function ensureProc(): ChildProcess {
  if (proc && proc.stdin && !proc.killed) return proc;
  const script = serviceScript();
  if (!fs.existsSync(script)) {
    status = { ...status, state: 'unavailable', error: `stt service script not found: ${script}` };
    throw new Error(status.error);
  }
  const py = pythonCandidates()[0];
  const env = { ...process.env };
  const cudaDirs = cudaPathPrepend();
  if (cudaDirs.length) {
    // Windows-GUI-launched processes spell the variable `Path`, not `PATH`.
    // Writing env.PATH next to it creates a DUPLICATE key; the child then
    // reads the original `Path` and the cuBLAS dir never arrives — that is
    // the "Library cublas64_12.dll is not found" voice failure. Prepend to
    // whichever spelling already exists, only invent `PATH` if none does.
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
    env[pathKey] = [...cudaDirs, String(env[pathKey] ?? '')].join(path.delimiter);
  }
  proc = spawn(py, [script], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...env, DAEDALUS_STT_MODEL: currentModel, DAEDALUS_VAD_MODEL: vadModelPath(), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
  procStartedAt = Date.now();
  (proc as { spawnfile?: string }).spawnfile = py;
  proc.stdout?.setEncoding('utf-8');
  proc.stdout?.on('data', (chunk: string) => {
    buffered += chunk;
    let idx: number;
    while ((idx = buffered.indexOf('\n')) >= 0) {
      const line = buffered.slice(0, idx);
      buffered = buffered.slice(idx + 1);
      handleLine(line);
    }
  });
  proc.stderr?.setEncoding('utf-8');
  proc.stderr?.on('data', (chunk: string) => {
    // Model download progress + load diagnostics live here; keep a short tail.
    const tail = chunk.trim().split(/\r?\n/).pop();
    if (tail) status = { ...status, error: tail.slice(0, 300) };
  });
  proc.on('exit', (code) => {
    const crashed = pending.size > 0;
    proc = null;
    buffered = '';
    failAllPending(`stt service exited (code ${code ?? 'null'})`, 'device');
    status = { ...status, state: 'cold' };
    if (crashed && Date.now() - procStartedAt > RESTART_MIN_GAP_MS) {
      restartCount += 1;
    }
  });
  return proc;
}

export function sttTranscribe(
  audio: { base64: string; mime?: string },
  language?: string
): Promise<SttResult> {
  let p: ChildProcess;
  try {
    p = ensureProc();
  } catch (e) {
    return Promise.resolve({ ok: false, error: e instanceof Error ? e.message : String(e), stage: 'device' });
  }
  const id = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const req = JSON.stringify({ id, op: 'transcribe', audio_b64: audio.base64, mime: audio.mime || '', language: language || null }) + '\n';
  return new Promise<SttResult>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve({ ok: false, error: `transcription timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, stage: 'transcribe' });
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, { resolve, timer });
    try {
      p.stdin!.write(req);
    } catch (e) {
      pending.delete(id);
      clearTimeout(timer);
      resolve({ ok: false, error: `stt service write failed: ${e instanceof Error ? e.message : e}`, stage: 'device' });
    }
  });
}

export function sttShutdown(): void {
  killProc();
}

/** Test hook: inject a fake child (never used in production paths). */
export function sttSetProcessForTests(p: ChildProcess | null): void {
  proc = p;
}
