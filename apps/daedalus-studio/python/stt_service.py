# stt_service.py — local speech-to-text for DAEDALUS Studio.
#
# Protocol: JSON-lines over stdio. One JSON object per line, both directions.
#   in : {"id": "<req id>", "op": "transcribe", "audio_b64": "...", "mime": "audio/webm", "language": "fa"|null}
#   in : {"id": "<req id>", "op": "status"}
#   in : {"op": "ping"}                                  (no id → no reply needed)
#   out: {"id": "...", "ok": true, "text": "...", "language": "fa", "duration_s": 2.3,
#         "speech_s": 7.5, "trimmed": true, "vad": "on"|"unavailable"}
#   out: {"id": "...", "ok": false, "error": "...", "stage": "downloading"|"loading"|"transcribe"|"device"|"vad"}
#   out: {"type": "status", "state": "cold"|"downloading"|"loading"|"ready", "device": "cuda"|"cpu",
#         "model": "...", "vad": "ready"|"cold"|"unavailable", "vad_model": "silero_vad.onnx"}
#
# Design rules (match the app's honesty charter):
#   - Never emit fake text. Every failure is a real error with a stage label.
#   - Model loads lazily on first transcribe; stays resident (keep-alive).
#   - CUDA fp16 preferred (verified working on this machine's RTX 5060 / CT2 4.8.1);
#     falls back to CPU int8 with a truthful device report.
#
# Local VAD (v1.11): Silero through sherpa-onnx runs BEFORE whisper and gates
# the decode. Honest scope — faster-whisper already runs its own internal
# VAD (vad_filter=True); this layer adds three real things:
#   1. a pre-flight gate: pure silence/noise returns a real "no speech" error
#      with stage label "vad" instead of a whisper hallucination;
#   2. real speech timing (speech_s + speech_segments) reported to the UI;
#   3. silence clipping: whisper decodes only the voiced span (faster).
# It is never faked: a missing sherpa-onnx/model means transcribe runs on the
# untrimmed audio and the reply carries vad:"unavailable" + the real reason.
#
# Env overrides (used by the test-suite to run the tiny 'base' model):
#   DAEDALUS_STT_MODEL   default: deepdml/faster-whisper-large-v3-turbo-ct2
#                        (set Systran/faster-whisper-large-v3 for max accuracy)
#   DAEDALUS_STT_DEVICE  default: auto (cuda → cpu)
#   DAEDALUS_VAD_MODEL          default: <this dir>/silero_vad.onnx
#   DAEDALUS_VAD_THRESHOLD      default: 0.5
#   DAEDALUS_VAD_MIN_SILENCE    default: 0.8  (s of quiet that closes a segment)
#   DAEDALUS_VAD_MIN_SPEECH     default: 0.1  (s — shorter bursts are dropped)
# 'use strict' equivalent: python3, no prints to stdout except protocol lines.
import base64
import io
import json
import os
import sys
import tempfile
import time
import wave

# Windows pipes decode with the LOCALE codec (cp1256/cp1252 + surrogateescape):
# Persian transcript bytes arrive as mojibake with lone surrogates and any write
# then crashes with `UnicodeEncodeError: surrogates not allowed` (observed live
# on 2026-09-23). Own both directions before any I/O — same fix as tts_service.
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

MODEL_ID = os.environ.get("DAEDALUS_STT_MODEL", "deepdml/faster-whisper-large-v3-turbo-ct2")
DEVICE_PREF = os.environ.get("DAEDALUS_STT_DEVICE", "auto")

_state = {
    "state": "cold",  # cold | downloading | loading | ready
    "device": None,
    "model": MODEL_ID,
    "error": None,
}
_model = None  # faster_whisper.WhisperModel once ready
_cuda_disabled = False  # set after a cuda failure at INFERENCE (see _downgrade_to_cpu)
_dll_handles = []  # keep os.add_dll_directory handles alive

# ---- Local VAD (Silero via sherpa-onnx) ---------------------------------------
VAD_MODEL = os.environ.get(
    "DAEDALUS_VAD_MODEL",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "silero_vad.onnx"),
)
VAD_THRESHOLD = float(os.environ.get("DAEDALUS_VAD_THRESHOLD", "0.5"))
VAD_MIN_SILENCE = float(os.environ.get("DAEDALUS_VAD_MIN_SILENCE", "0.8"))
VAD_MIN_SPEECH = float(os.environ.get("DAEDALUS_VAD_MIN_SPEECH", "0.1"))
VAD_WINDOW = 512          # Silero's required window at 16 kHz
VAD_MAX_SPEECH = 30.0     # hard cap per segment (a long talk is cut here)
VAD_SAMPLE_RATE = 16000
VAD_LEAD_PAD_S = 0.2      # keep a little audio before the first voiced sample
VAD_TAIL_PAD_S = 0.3      # …and after the last one (whisper likes context)

_vad = None        # sherpa_onnx.VoiceActivityDetector once loaded
_vad_error = None  # honest reason when the detector cannot be built
_vad_load_tried = False


def _ensure_vendor_cuda():
    """Windows belt-and-braces for the reported voice failure:
    'Library cublas64_12.dll is not found or cannot be loaded'.

    ctranslate2 resolves cublas LAZILY through the process PATH at first
    inference — model load succeeds either way, so the load ladder cannot
    catch this. The hermes venv ships no CUDA 12 runtime of its own; LM
    Studio does. The Electron parent prepends that dir too, but if Windows
    spells the variable `Path`, a naive env.PATH write creates a duplicate
    key and the child silently reads the original. Do the prepend here as
    well: idempotent (skipped when already present) and spelling-proof."""
    if sys.platform != "win32":
        return
    root = os.path.join(os.path.expanduser("~"), ".lmstudio", "extensions", "backends", "vendor")
    try:
        entries = sorted(os.listdir(root))
    except OSError:
        return
    parts = os.environ.get("PATH", "").split(os.pathsep)
    for entry in entries:
        d = os.path.join(root, entry)
        if not os.path.isfile(os.path.join(d, "cublas64_12.dll")) or d in parts:
            continue
        os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
        parts.append(d)
        sys.stderr.write(f"stt: PATH += {d} (cublas64_12.dll vendor dir)\n")
        if hasattr(os, "add_dll_directory"):
            _dll_handles.append(os.add_dll_directory(d))  # flag-based loaders


_ensure_vendor_cuda()

# Persian-first decoding hints; helps punctuation and prevents English drift
# on short fa utterances. Harmless for other languages.
FA_INITIAL_PROMPT = "متن فارسی رونویسی دقیق با علائم نگارشی."

FA_HEURISTIC_LANGS = ("fa", "pes", "fas")


def _emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _status_emit():
    _emit({
        "type": "status",
        "state": _state["state"],
        "device": _state["device"],
        "model": _state["model"],
        "vad": _vad_state(),
        "vad_model": os.path.basename(VAD_MODEL),
        **({"vad_error": _vad_error} if _vad_error else {}),
    })


def _load_model():
    """Load lazily. Raises with an honest, stage-labelled message on failure."""
    global _model
    if _model is not None:
        return _model
    from faster_whisper import WhisperModel  # imported here so `status` works pre-download

    _state["state"] = "loading"
    _status_emit()
    last_err = None
    auto_plan = [("cuda", "float16"), ("cpu", "int8")]
    if _cuda_disabled:  # a previous cuda inference failed — do not relight it
        auto_plan = [("cpu", "int8")]
    device_plan = (
        auto_plan
        if DEVICE_PREF == "auto"
        else [(DEVICE_PREF, "float16" if DEVICE_PREF == "cuda" else "int8")]
    )
    for device, ctype in device_plan:
        try:
            t0 = time.time()
            m = WhisperModel(MODEL_ID, device=device, compute_type=ctype)
            _model = m
            _state["device"] = device
            _state["state"] = "ready"
            _state["error"] = None
            _status_emit()
            sys.stderr.write(
                json.dumps({"load_s": round(time.time() - t0, 1), "device": device, "compute": ctype}) + "\n"
            )
            return _model
        except Exception as e:  # noqa: BLE001 — report the real reason per device
            last_err = e
            sys.stderr.write(f"load failed on {device}/{ctype}: {type(e).__name__}: {e}\n")
    _state["state"] = "cold"
    _state["error"] = f"{type(last_err).__name__}: {last_err}"
    _status_emit()
    raise RuntimeError(f"model load failed on all devices: {last_err}")


def _vad_state():
    """ready | unavailable | cold — 'cold' means we have not tried yet."""
    if _vad is not None:
        return "ready"
    if _vad_load_tried and _vad_error:
        return "unavailable"
    return "cold"


def _load_vad():
    """Lazy-load Silero VAD. Returns the detector, or None with a real reason.

    sherpa-onnx is imported here (not at module import): the `status` op must
    answer even on a machine without it, and the service must still be able to
    transcribe without VAD — just honestly labelled.
    """
    global _vad, _vad_error, _vad_load_tried
    if _vad is not None:
        return _vad
    if _vad_load_tried:
        return None
    _vad_load_tried = True
    try:
        if not os.path.isfile(VAD_MODEL):
            raise FileNotFoundError(f"VAD model not found: {VAD_MODEL}")
        import sherpa_onnx  # noqa: PLC0415 — deliberate lazy import

        silero = sherpa_onnx.SileroVadModelConfig(
            model=VAD_MODEL,
            threshold=VAD_THRESHOLD,
            min_silence_duration=VAD_MIN_SILENCE,
            min_speech_duration=VAD_MIN_SPEECH,
            window_size=VAD_WINDOW,
            max_speech_duration=VAD_MAX_SPEECH,
        )
        _vad = sherpa_onnx.VoiceActivityDetector(
            sherpa_onnx.VadModelConfig(silero_vad=silero), buffer_size_in_seconds=30.0
        )
        _vad_error = None
        sys.stderr.write(f"stt: VAD ready ({os.path.basename(VAD_MODEL)})\n")
        return _vad
    except Exception as e:  # noqa: BLE001 — a missing VAD is a fact, not a crash
        _vad_error = f"{type(e).__name__}: {e}"
        sys.stderr.write(f"stt: VAD unavailable — {_vad_error}\n")
        return None


def _decode_pcm16k(path):
    """Decode anything PyAV reads (webm/opus from the browser, wav, mp3) into
    16 kHz mono float32 samples. Raises with the real decoder error."""
    import av  # lazy: only needed when audio actually arrives
    import numpy as np

    resampler = av.audio.resampler.AudioResampler(format="s16", layout="mono", rate=VAD_SAMPLE_RATE)
    chunks = []
    with av.open(path) as container:
        for frame in container.decode(audio=0):
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray().tobytes())
        for out in resampler.resample(None):
            chunks.append(out.to_ndarray().tobytes())
    raw = b"".join(chunks)
    if not raw:
        return np.zeros(0, dtype="float32")
    return np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768.0


def _speech_span(samples):
    """Run Silero over the whole clip.

    Returns (start_s, end_s, [(start_s, end_s), …]) clipped to the clip with a
    small lead/tail pad, or None when there is no speech (or no VAD).
    `seg.start` is a sample index in this pybind; `vad.front` is a property.
    """
    vad = _load_vad()
    if vad is None:
        return None
    total = len(samples)
    if total < VAD_WINDOW:
        return None
    bounds = []

    def drain(now_s):
        while not vad.empty():
            seg = vad.front
            n = len(seg.samples)
            start_s = getattr(seg, "start", None)
            if start_s is None:  # defensive: older bindings expose samples only
                start_s = max(0, int(now_s * VAD_SAMPLE_RATE) - n)
            end_s = (start_s + n) / VAD_SAMPLE_RATE
            bounds.append((start_s / VAD_SAMPLE_RATE, end_s))
            vad.pop()

    for i in range(0, total - VAD_WINDOW + 1, VAD_WINDOW):
        vad.accept_waveform(samples[i : i + VAD_WINDOW].tolist())
        drain((i + VAD_WINDOW) / VAD_SAMPLE_RATE)
    vad.flush()
    drain(total / VAD_SAMPLE_RATE)

    if not bounds:
        return None
    clip_s = total / VAD_SAMPLE_RATE
    start_s = max(0.0, min(b[0] for b in bounds) - VAD_LEAD_PAD_S)
    end_s = min(clip_s, max(b[1] for b in bounds) + VAD_TAIL_PAD_S)
    if end_s - start_s < VAD_MIN_SPEECH:
        return None
    return start_s, end_s, bounds


def _write_wav_samples(path, samples):
    """Write 16 kHz mono s16 PCM — the shape faster-whisper reads fastest."""
    import numpy as np

    pcm = np.clip(samples * 32768.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(VAD_SAMPLE_RATE)
        w.writeframes(pcm.tobytes())
    return path


def _set_vad_error(msg):
    """Poison the detector for this process and remember the real reason."""
    global _vad, _vad_error, _vad_load_tried
    _vad = None
    _vad_error = msg
    _vad_load_tried = True


def _prepare_audio(tmpdir, path):
    """VAD pass before whisper. Returns (path_to_decode, meta).

    meta = {"vad": "on"|"unavailable"|"no-speech", "trimmed": bool,
            "speech_s": float|None, "segments": [[start_s, end_s], …], "error": str|None}

    Never raises: a VAD failure downgrades to decoding the original file and the
    meta says so ("unavailable" + the real error). "no-speech" is the honest
    pre-flight verdict — the caller must not transcribe that clip.
    """
    meta = {"vad": "unavailable", "trimmed": False, "speech_s": None, "segments": [], "error": _vad_error}
    if _load_vad() is None:
        meta["error"] = _vad_error
        return path, meta
    try:
        samples = _decode_pcm16k(path)
        span = _speech_span(samples)
        if span is None:
            meta["vad"] = "no-speech"
            return path, meta
        start_s, end_s, bounds = span
        clip_s = len(samples) / VAD_SAMPLE_RATE
        meta["vad"] = "on"
        meta["speech_s"] = round(sum(b[1] - b[0] for b in bounds), 2)
        meta["segments"] = [[round(b[0], 2), round(b[1], 2)] for b in bounds]
        if start_s > 0.05 or end_s < clip_s - 0.05:
            lo = int(start_s * VAD_SAMPLE_RATE)
            hi = min(len(samples), int(end_s * VAD_SAMPLE_RATE))
            meta["trimmed"] = True
            return _write_wav_samples(os.path.join(tmpdir, "trimmed.wav"), samples[lo:hi]), meta
        return path, meta
    except Exception as e:  # noqa: BLE001 — a VAD bug must never kill STT
        _set_vad_error(f"{type(e).__name__}: {e}")
        meta.update({"vad": "unavailable", "trimmed": False, "speech_s": None, "segments": [], "error": _vad_error})
        sys.stderr.write(f"stt: VAD pass failed — {_vad_error} (decoding the untrimmed clip)\n")
        return path, meta


def _write_wav(tmpdir, audio_bytes, mime):
    """Decode to a WAV path faster-whisper/PyAV can read. Browser webm/opus
    passes straight through (PyAV demuxes it); bare PCM from tests is wrapped."""
    lower = (mime or "").lower()
    if "wav" in lower or "wave" in lower or "pcm" in lower or "x-raw" in lower:
        # Accept raw 16k mono s16 PCM too — tests synthesize this.
        path = os.path.join(tmpdir, "in.wav")
        with wave.open(path, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(16000)
            w.writeframes(audio_bytes)
        return path
    ext = ".webm" if "webm" in lower else ".ogg" if "ogg" in lower else ".mp3" if "mp3" in lower else ".bin"
    path = os.path.join(tmpdir, "in" + ext)
    with open(path, "wb") as f:
        f.write(audio_bytes)
    return path


def _looks_like_device_error(exc):
    msg = str(exc).lower()
    return any(k in msg for k in ("cublas", "cudnn", "cuda", "gpu", "out of memory"))


def _downgrade_to_cpu(reason):
    """Poison the GPU for THIS process; the next load starts at cpu/int8."""
    global _model, _cuda_disabled
    sys.stderr.write(f"stt: disabling cuda for this process ({reason})\n")
    _model = None
    _cuda_disabled = True
    _state["device"] = None


def _run_transcribe(model, path, language):
    segments, info = model.transcribe(
        path,
        language=language or None,
        beam_size=5,
        vad_filter=True,
        condition_on_previous_text=False,
        initial_prompt=FA_INITIAL_PROMPT if language == "fa" else None,
    )
    return [seg.text.strip() for seg in segments], info


def _transcribe(req):
    audio_b64 = req.get("audio_b64") or ""
    if not audio_b64:
        return {"id": req.get("id"), "ok": False, "error": "empty audio payload", "stage": "transcribe"}
    try:
        audio_bytes = base64.b64decode(audio_b64, validate=True)
    except Exception as e:  # noqa: BLE001
        return {"id": req.get("id"), "ok": False, "error": f"bad base64: {e}", "stage": "transcribe"}

    model = _load_model()  # may raise RuntimeError → caught in dispatch

    with tempfile.TemporaryDirectory(prefix="daedalus-stt-") as tmpdir:
        path = _write_wav(tmpdir, audio_bytes, req.get("mime"))
        # ---- Local VAD gate (v1.11) ------------------------------------------
        # Whisper decodes silence or a noisy room into confident nonsense lines
        # ("زیرنویس…" ghosts). Silero decides first: no voiced span → an honest
        # stage "vad" error; a voiced span → decode only that span.
        path, vad = _prepare_audio(tmpdir, path)
        if vad["vad"] == "no-speech":
            return {
                "id": req.get("id"),
                "ok": False,
                "stage": "vad",
                "error": "گفتارِ انسانی در این کلیپ پیدا نشد — رونویسی انجام نشد (Silero VAD).",
            }
        language = req.get("language") or None
        t0 = time.time()
        try:
            parts, info = _run_transcribe(model, path, language)
        except Exception as e:  # noqa: BLE001 — surface the real decode/inference error
            # cublas resolves LAZILY at first inference, so a missing/damaged
            # CUDA runtime passes the load ladder and only explodes here.
            # Honest fix: a real CPU downgrade + one retry — the user must
            # never see a raw "Library cublas64_12.dll is not found".
            if _state.get("device") == "cuda" and _looks_like_device_error(e):
                _downgrade_to_cpu(f"{type(e).__name__}: {e}")
                try:
                    model = _load_model()
                    parts, info = _run_transcribe(model, path, language)
                except Exception as e2:  # noqa: BLE001
                    return {"id": req.get("id"), "ok": False, "error": f"{type(e2).__name__}: {e2}", "stage": "transcribe"}
            else:
                return {"id": req.get("id"), "ok": False, "error": f"{type(e).__name__}: {e}", "stage": "transcribe"}
        text = " ".join(p for p in parts if p).strip()
        lang = info.language
        # Whisper often tags short Persian clips as its closest neighbor; normalize
        # the common false labels so the UI can show the truth about the language.
        if lang not in FA_HEURISTIC_LANGS and any("\u0600" <= ch <= "\u06FF" for ch in text):
            lang = "fa"
        out = {
            "id": req.get("id"),
            "ok": True,
            "text": text,
            "language": lang,
            "duration_s": round(time.time() - t0, 2),
            "vad": "on" if vad["vad"] == "on" else "unavailable",
            "trimmed": bool(vad["trimmed"]),
        }
        if vad["speech_s"] is not None:
            out["speech_s"] = vad["speech_s"]
            out["speech_segments"] = vad["segments"]
        if vad["error"]:
            out["vad_error"] = vad["error"]
        return out


def dispatch(req):
    op = req.get("op")
    if op == "status":
        return {
            "type": "status",
            "state": _state["state"],
            "device": _state["device"],
            "model": _state["model"],
            "vad": _vad_state(),
            "vad_model": os.path.basename(VAD_MODEL),
            **({"vad_error": _vad_error} if _vad_error else {}),
        }
    if op == "ping":
        return None
    if op == "transcribe":
        try:
            return _transcribe(req)
        except RuntimeError as e:
            stage = "device" if "load failed" in str(e) else "loading"
            return {"id": req.get("id"), "ok": False, "error": str(e), "stage": stage}
        except Exception as e:  # noqa: BLE001
            return {"id": req.get("id"), "ok": False, "error": f"{type(e).__name__}: {e}", "stage": "loading"}
    return {"id": req.get("id"), "ok": False, "error": f"unknown op {op!r}", "stage": "transcribe"}


def main():
    _status_emit()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as e:
            _emit({"id": None, "ok": False, "error": f"bad json line: {e}", "stage": "transcribe"})
            continue
        out = dispatch(req)
        if out is not None:
            _emit(out)


if __name__ == "__main__":
    main()
