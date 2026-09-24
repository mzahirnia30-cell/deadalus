// voiceContract.test.mjs — the voice stack's executable contract (v1.9).
// Source-level guarantees (the stack spans python + main + renderer; the live
// services are integration-tested separately). Each test pins one rule a
// regression would break:
//   1. main grants the mic (the root cause of the dead voice feature)
//   2. renderer STT is whisper-only (no dead Web Speech / provider paths)
//   3. TTS streams through the bridge with an honest system fallback
//   4. the python services speak JSON-lines with ids and honest errors
//   5. the cuBLAS dir reaches the child under ANY Windows PATH spelling
//      (a duplicate env.PATH key silently drops the prepend — reported bug)
//   6. cublas resolves lazily at inference: python bootstraps PATH itself and
//      downgrades cuda→cpu instead of surfacing "cublas64_12.dll is not found"
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

// 7. a spoken transcript is a CONVERSATION: it must bypass the task chips,
//    both immediately and when it was queued while busy (reported bug — voice
//    transcripts fell into the multi-minute Plan+Build pipeline and felt dead)

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('main grants media/audioCapture via permission handlers (mic root-cause fix)', () => {
  const main = read('src/main/index.ts');
  assert.match(main, /setPermissionRequestHandler/, 'request handler must exist');
  assert.match(main, /setPermissionCheckHandler/, 'check handler must exist');
  // audio-only media grants: video stays denied
  assert.match(main, /t === 'audio'/, 'media grant must be audio-scoped');
});

test('renderer STT is the local whisper only — dead paths removed', () => {
  const voice = read('src/renderer/services/voice.ts');
  assert.match(voice, /recordToWhisper/, 'whisper recorder must exist');
  assert.match(voice, /sttTranscribe/, 'must route through the stt bridge');
  // Dead paths must be gone from CODE, not from comments — strip comments first.
  const code = voice.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /SpeechRecognition|webkitSpeechRecognition/, 'Web Speech path removed');
  assert.doesNotMatch(code, /aiTranscribe|audio\/transcriptions/, 'provider STT path removed');
});

test('TTS streams through the bridge and falls back honestly', () => {
  const voice = read('src/renderer/services/voice.ts');
  assert.match(voice, /onTtsAudio/, 'stream subscription must exist');
  assert.match(voice, /ttsStop/, 'stop must reach the service');
  assert.match(voice, /صدای سیستم/, 'fallback must be reported, not silent');
});

test('voice sends bypass task mode — direct and queued (never a task brief)', () => {
  const chat = read('src/renderer/routes/Chat.tsx');
  // fromVoice is derived from the talk loop's override text + talkRef...
  assert.match(chat, /const fromVoice = typeof overrideText === 'string' && talkRef\.current/,
    'a voice transcript must be recognisable');
  // ...and gates BOTH the immediate send and the queue's asTask flag.
  assert.match(chat, /taskMode && !fromVoice\) \? sendTask\(text\) : send\(/,
    'direct send: voice always goes to plain chat');
  assert.match(chat, /fromVoice \? false : !!taskMode/,
    'queued voice must not drain as a task');
});

test('python STT service: JSON-lines protocol, honest stages, no fake text', () => {
  const py = read('python/stt_service.py');
  assert.match(py, /"op":\s*"transcribe"|'transcribe'/, 'transcribe op');
  assert.match(py, /beam_size=5/, 'accuracy settings pinned');
  assert.match(py, /vad_filter=True/, 'VAD on');
  assert.match(py, /large-v3-turbo|DAEDALUS_STT_MODEL/, 'turbo default (env-overridable)');
  assert.match(py, /float16[\s\S]{0,40}int8/, 'cuda fp16 → cpu int8 ladder');
});

test('python TTS service: chunked streaming with end marker', () => {
  const py = read('python/tts_service.py');
  assert.match(py, /fa-IR-FaridNeural/, 'DAEDALUS fa voice pinned');
  assert.match(py, /"type":\s*"audio"/, 'audio chunk events');
  assert.match(py, /"type":\s*"end"/, 'end event so the renderer can unsubscribe');
});

test('preload exposes the voice bridge surface', () => {
  const preload = read('src/preload/index.ts');
  for (const fn of ['sttStatus', 'sttTranscribe', 'ttsSpeak', 'ttsStop', 'onTtsAudio']) {
    assert.match(preload, new RegExp(fn), `preload must expose ${fn}`);
  }
});

// 5 ────────────────────────────────────────────────────────────────────────
test('stt bridge targets the existing PATH key, never a duplicate', () => {
  const stt = read('src/main/stt.ts');
  assert.match(stt, /toUpperCase\(\) === 'PATH'/, 'must find the real key spelling');
  const code = stt.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /env\.PATH\s*=\s*\[/, 'raw env.PATH write recreates the duplicate-key bug');
  assert.match(code, /env\[pathKey\]/, 'prepend must target the found key');
  // a vendor dir only counts if it actually ships the DLL
  assert.match(code, /cublas64_12\.dll/, 'vendor dir must be validated by the file itself');
});

// 6 ────────────────────────────────────────────────────────────────────────
test('python STT self-heals cublas and downgrades cuda to cpu at inference', () => {
  const py = read('python/stt_service.py');
  assert.match(py, /_ensure_vendor_cuda/, 'in-process PATH bootstrap exists');
  assert.match(py, /^_ensure_vendor_cuda\(\)$/m, 'bootstrap runs at module load');
  assert.match(py, /cublas64_12\.dll/, 'bootstrap targets the exact missing DLL');
  assert.match(py, /add_dll_directory/, 'flag-based loaders covered too');
  // the poison flag: set, respected by the load ladder, cleared never
  assert.match(py, /_cuda_disabled = False/);
  assert.match(py, /if _cuda_disabled/);
  // inference error classification + real downgrade + retry call site
  assert.match(py, /_looks_like_device_error/);
  assert.ok((py.match(/_downgrade_to_cpu/g) || []).length >= 2, 'downgrade defined AND invoked');
  assert.match(py, /_run_transcribe/, 'shared runner so the retry is one call');
});

// 7 ────────────────────────────────────────────────────────────────────────
test('conversation loop: speakUntilDone waits for real silence, not a guess', () => {
  const v = read('src/renderer/services/voice.ts');
  assert.ok(v.includes('export function speakUntilDone'), 'speakUntilDone exists');
  assert.ok(v.includes('playbackEndsAt'), 'tracks the audio timeline to its end');
  assert.ok(v.includes('lastChunkAt'), 'tracks chunk arrival (stream end)');
  assert.ok(v.includes('lastSynthesis'), 'knows when synthesis settled');
  assert.ok(v.includes('180_000'), 'honest deadline instead of an infinite loop');
  assert.ok(v.includes('silenceMs'), 'auto-stop silence window exists (RMS watcher)');
});

// 8 ────────────────────────────────────────────────────────────────────────
test('hands-free chat loop: auto-send + spoken reply + re-arm, bounded retries', () => {
  const chat = read('src/renderer/routes/Chat.tsx');
  assert.ok(chat.includes('talkMode'), 'conversation toggle exists');
  assert.ok(chat.includes('void doSend(t)'), 'transcript is auto-sent');
  assert.ok(chat.includes('speakUntilDone(lastMsg.content'), 'reply spoken to completion');
  assert.ok(chat.includes('void startVoice()'), 'mic re-arms after the reply');
  assert.ok(chat.includes('talkFailsRef'), 'bounded retries — never a silent spin');
  assert.ok(chat.includes('toggleTalk'), 'one switch arms and disarms the loop');
});

// 9 ────────────────────────────────────────────────────────────────────────
test('startup-error log self-heals after a clean run (stale banner fix)', () => {
  const idx = read('src/main/index.ts');
  assert.ok(idx.includes('errorsThisRun'), 'tracks errors of the current run');
  assert.ok(idx.includes('!errorsThisRun && !startupLogCleared'), 'clears only after a fully clean run');
  assert.ok(idx.includes('startup-errors.log'), 'targets the real file');
  assert.ok(idx.includes('errorsThisRun = true;'), 'writeStartupError marks the run dirty');
});
