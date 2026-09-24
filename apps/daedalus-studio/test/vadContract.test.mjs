// vadContract.test.mjs — the local VAD contract (v1.11).
//
// What this pins down, and why each rule exists:
//   1. the service gates the decode with Silero BEFORE whisper runs — a silent
//      room must produce a real "no speech" error, never an invented transcript;
//   2. the VAD is honestly degradable: no sherpa-onnx / no model ⇒ transcribe
//      still works and the reply carries vad:"unavailable" + the real reason;
//   3. the model actually SHIPS (extraResources filter) — otherwise the packaged
//      app would report "unavailable" forever and nobody would notice;
//   4. main passes the model path down and forwards the VAD fields to the UI;
//   5. live: the probe proves the speech-trained model rejects noise (and, when
//      a real clip is available, detects the speech) — skipped honestly when the
//      ML venv is not on this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const VENV_PY = path.join(os.homedir(), 'AppData', 'Local', 'hermes', 'hermes-agent', 'venv', 'Scripts', 'python.exe');

function sherpaAvailable() {
  if (!fs.existsSync(VENV_PY)) return false;
  try {
    execFileSync(VENV_PY, ['-c', 'import sherpa_onnx, numpy, av'], { stdio: 'pipe', timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
}

test('stt_service gates the decode with Silero before whisper runs', () => {
  const svc = read('python/stt_service.py');
  assert.match(svc, /SileroVadModelConfig/, 'Silero config must be built');
  assert.match(svc, /VoiceActivityDetector/, 'VAD detector must be created');
  assert.match(svc, /while not vad\.empty\(\)/, 'sherpa API: drain with while not vad.empty()');
  assert.match(svc, /vad\.front/, 'front is a property, not a call');
  assert.match(svc, /vad\.flush\(\)/, 'the tail of a clip must be flushed');
  assert.match(svc, /min_silence_duration/, 'endpointing must be configured');
  // Ordering proof: the "no speech" verdict returns BEFORE whisper is asked.
  const vadReturn = svc.indexOf('"stage": "vad"');
  const decode = svc.indexOf('parts, info = _run_transcribe');
  assert.ok(vadReturn > 0, 'a stage "vad" result must exist');
  assert.ok(decode > vadReturn, 'the VAD verdict must be decided before _run_transcribe is called');
  // The gate must not swallow a real "nothing there" — it is an error, not a fake ok.
  assert.doesNotMatch(svc, /"stage": "vad"[\s\S]{0,120}"ok": True/, 'a no-speech verdict is never ok:true');
});

test('VAD degrades honestly: no sherpa/model means vad:"unavailable", never a fake ready', () => {
  const svc = read('python/stt_service.py');
  assert.match(svc, /DAEDALUS_VAD_MODEL/, 'model path must be env-driven');
  assert.match(svc, /_vad_error/, 'the failure reason must be kept');
  assert.match(svc, /_set_vad_error/, 'a failed VAD pass must be recorded, not hidden');
  assert.match(svc, /"vad": "unavailable"/, 'a missing VAD must be labelled in the reply');
  assert.match(svc, /"vad": _vad_state\(\)/, 'status must report the VAD state');
  // Lazy import: the `status` op must answer on a machine without sherpa-onnx.
  const lazyImport = svc.indexOf('import sherpa_onnx');
  const defLoadVad = svc.indexOf('def _load_vad');
  const defDecode = svc.indexOf('def _decode_pcm16k');
  assert.ok(lazyImport > 0 && defLoadVad > 0 && defDecode > 0, 'loader and decode helper must exist');
  assert.ok(lazyImport > defLoadVad && lazyImport < defDecode,
    'sherpa-onnx must be imported INSIDE _load_vad (lazy), not at module import');
});

test('the VAD model ships with the app (extraResources filter)', () => {
  const pkg = JSON.parse(read('package.json'));
  const entry = (pkg.build.extraResources || []).find((r) => r.from === 'python');
  assert.ok(entry, 'the python/ extraResources entry must exist');
  assert.ok(entry.filter.includes('*.onnx'), 'python/*.onnx must ship — otherwise packaged VAD is dead');
  const model = path.join(root, 'python', 'silero_vad.onnx');
  assert.ok(fs.existsSync(model), 'the model file must exist in the repo');
  const size = fs.statSync(model).size;
  assert.ok(size > 100_000, `model looks truncated (${size} bytes)`);
});

test('main passes the model path and forwards VAD fields to the renderer', () => {
  const stt = read('src/main/stt.ts');
  assert.match(stt, /function vadModelPath/, 'the main process must resolve the model path');
  assert.match(stt, /DAEDALUS_VAD_MODEL: vadModelPath\(\)/, 'the child must receive DAEDALUS_VAD_MODEL');
  assert.match(stt, /vadModel: \(msg\.vad_model/, 'status must carry the model name');
  assert.match(stt, /msg\.speech_s/, 'speech timing must reach the UI');
  const dts = read('src/renderer/types/electron.d.ts');
  assert.match(dts, /vad\?: string/, 'the bridge type must expose vad');
  const voice = read('src/renderer/services/voice.ts');
  assert.match(voice, /stage === 'vad'/, 'the recorder must explain a no-speech clip honestly');
});

const skip = sherpaAvailable() ? false : 'ML venv (sherpa-onnx) not available on this machine';

test('probe: Silero rejects silence+noise (no speech = no segments)', { skip }, () => {
  const out = execFileSync(VENV_PY, [path.join(root, 'test', 'fixtures', 'vad_probe.py'), '--expect-none'], {
    encoding: 'utf8', timeout: 120_000,
  });
  assert.match(out, /VAD PROBE \(negative\): PASS/, 'the probe must pass:\n' + out);
});

test('probe: real speech is detected and endpointed', { skip }, () => {
  const clip = process.env.DAEDALUS_VAD_CLIP || path.join(os.tmpdir(), 'daedalus-voice-test.wav');
  if (!fs.existsSync(clip)) {
    // No real speech on this machine: say so instead of asserting on nothing.
    console.log('vadContract: no speech clip (set DAEDALUS_VAD_CLIP) — positive probe skipped');
    return;
  }
  const out = execFileSync(VENV_PY, [path.join(root, 'test', 'fixtures', 'vad_probe.py'), clip], {
    encoding: 'utf8', timeout: 180_000,
  });
  assert.match(out, /VAD PROBE: PASS/, 'the probe must pass:\n' + out);
});

