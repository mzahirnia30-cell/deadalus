// tts.ts — bridge to the DAEDALUS voice service (python/tts_service.py, edge-tts).
// Streaming: the child emits audio chunks as they are synthesized; this module
// forwards them to the renderer over `tts:audio` as they arrive, so playback
// starts ~2s after the request instead of after the full sentence. A stop
// signal kills the current utterance only.
'use strict';
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import { app, BrowserWindow } from 'electron';

export interface TtsSpeakResult {
  ok: boolean;
  chunks?: number;
  error?: string;
  voice?: string;
}

interface PendingSpeak {
  id: string;
  chunks: number;
  done: (r: TtsSpeakResult) => void;
  timer: NodeJS.Timeout;
}

const SPEAK_TIMEOUT_MS = 60_000;

let proc: ChildProcess | null = null;
let buffered = '';
let current: PendingSpeak | null = null;
let seq = 0; // event sequence for the renderer (stop → new utterance ordering)

function pythonPath(): string {
  const home = app.getPath('home');
  return path.join(home, 'AppData', 'Local', 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe');
}

function serviceScript(): string {
  const base = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '..', '..');
  return path.join(base, 'python', 'tts_service.py');
}

function win(): BrowserWindow | null {
  const wins = BrowserWindow.getAllWindows();
  return wins.length ? wins[0] : null;
}

function handleLine(line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (msg.type === 'status') return; // informational only
  const id = msg.id as string | null;
  if (!id || !current || current.id !== id) return;
  if (msg.type === 'audio') {
    current.chunks += 1;
    win()?.webContents.send('tts:audio', {
      seq: seq,
      chunkSeq: Number(msg.seq ?? 0),
      b64: String(msg.b64 ?? ''),
    });
    return;
  }
  if (msg.type === 'end') {
    finish({ ok: true, chunks: current.chunks });
    return;
  }
  if (msg.ok === false) {
    finish({ ok: false, error: String(msg.error ?? 'tts failed'), chunks: current.chunks });
  }
}

function finish(r: TtsSpeakResult): void {
  const cur = current;
  finishInternal(r);
  if (cur) cur.done(r);
}

function finishInternal(r: TtsSpeakResult): void {
  if (current) clearTimeout(current.timer);
  current = null;
  if (r.ok) seq += 1; // a completed utterance closes its event stream
}

function ensureProc(): ChildProcess {
  if (proc && proc.stdin && !proc.killed) return proc;
  const script = serviceScript();
  if (!fs.existsSync(script)) throw new Error(`tts service script not found: ${script}`);
  // UTF-8 pipes: the Windows locale codec must never decode fa text on these
  // streams — the exact root of "UnicodeEncodeError: surrogates not allowed".
  proc = spawn(pythonPath(), [script], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  });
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
  proc.stderr?.on('data', () => {
    /* diagnostics only; errors travel on stdout as {ok:false} */
  });
  proc.on('exit', () => {
    proc = null;
    buffered = '';
    if (current) finish({ ok: false, error: 'tts service exited mid-utterance', chunks: current.chunks });
  });
  return proc;
}

export function ttsSpeak(text: string, voice?: string): Promise<TtsSpeakResult> {
  if (current) {
    // One utterance at a time: the new speak implicitly stops the old one.
    finish({ ok: false, error: 'superseded by a new speak request', chunks: current.chunks });
    killProc();
  }
  let p: ChildProcess;
  try {
    p = ensureProc();
  } catch (e) {
    return Promise.resolve({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return new Promise<TtsSpeakResult>((resolve) => {
    const timer = setTimeout(() => {
      finish({ ok: false, error: `tts timed out after ${SPEAK_TIMEOUT_MS / 1000}s`, chunks: current?.chunks || 0 });
    }, SPEAK_TIMEOUT_MS);
    current = { id, chunks: 0, done: resolve, timer };
    try {
      p.stdin!.write(JSON.stringify({ id, op: 'speak', text, voice: voice || 'fa' }) + '\n');
    } catch (e) {
      finish({ ok: false, error: `tts write failed: ${e instanceof Error ? e.message : e}`, chunks: 0 });
    }
  });
}

export function ttsStop(): void {
  if (current) finish({ ok: false, error: 'stopped by user', chunks: current.chunks });
  killProc();
  seq += 1; // invalidate any in-flight audio events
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

export function ttsStatus(): { ok: boolean; voiceFa: string; voiceEn: string } {
  return { ok: true, voiceFa: 'fa-IR-FaridNeural', voiceEn: 'en-US-GuyNeural' };
}

export function ttsShutdown(): void {
  killProc();
}
