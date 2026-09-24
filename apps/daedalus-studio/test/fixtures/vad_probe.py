# vad_probe.py — definitive check that silero VAD endpointing works on REAL
# speech (the definitive check: white noise correctly produces no segment).
# Usage: python vad_probe.py [path-to-audio]
import os
import sys
import time
import tempfile

import numpy as np
import sherpa_onnx

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "python", "silero_vad.onnx")


def find_speech():
    """Prefer a real clip; fall back to synthesizing one with edge-tts."""
    if len(sys.argv) > 1 and os.path.isfile(sys.argv[1]):
        return sys.argv[1]
    env_clip = os.environ.get("DAEDALUS_VAD_CLIP")
    if env_clip and os.path.isfile(env_clip):
        return env_clip
    for cand in (
        os.path.join(tempfile.gettempdir(), "daedalus-voice-test.wav"),
    ):
        if os.path.isfile(cand):
            return cand
    # synthesize (network) — honest failure if unreachable
    import asyncio
    import edge_tts

    out = os.path.join(tempfile.gettempdir(), "vad-probe.mp3")

    async def gen():
        await edge_tts.Communicate(
            "سلام، این یک آزمایش واقعی است برای سنجش سیستم تشخیص پایان گفتار.",
            "fa-IR-DilaraNeural",
        ).save(out)

    asyncio.run(gen())
    return out


def to_pcm16k(path):
    import av

    container = av.open(path)
    resampler = av.audio.resampler.AudioResampler(format="s16", layout="mono", rate=16000)
    chunks = []
    for frame in container.decode(audio=0):
        for out in resampler.resample(frame):
            chunks.append(out.to_ndarray().tobytes())
    for out in resampler.resample(None):
        chunks.append(out.to_ndarray().tobytes())
    container.close()
    raw = b"".join(chunks)
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def detect(stream):
    """Run Silero over a float32 stream; returns [(start_s, end_s), ...] in stream time.

    `seg.start` is a SAMPLE index in this pybind and `vad.front` is a property
    (not callable) — both verified against sherpa-onnx 1.13.4.
    """
    sv = sherpa_onnx.SileroVadModelConfig(
        model=MODEL, threshold=0.5, min_silence_duration=0.8, min_speech_duration=0.1,
        window_size=512, max_speech_duration=30,
    )
    vad = sherpa_onnx.VoiceActivityDetector(sherpa_onnx.VadModelConfig(silero_vad=sv), buffer_size_in_seconds=30.0)
    segs = []

    def drain():
        while not vad.empty():
            seg = vad.front  # property in this pybind (not callable)
            n = len(seg.samples)
            s = getattr(seg, "start", 0) / 16000.0
            segs.append((round(s, 2), round(s + n / 16000.0, 2)))
            vad.pop()

    for i in range(0, max(0, len(stream) - 511), 512):
        vad.accept_waveform(stream[i : i + 512].tolist())
        drain()
    vad.flush()
    drain()
    return segs


def negative_mode():
    """Silence + white noise + silence: Silero must find NOTHING.

    This is the honesty gate the STT service relies on — a speech-trained model
    answering "no speech" is what stops whisper from inventing a transcript.
    """
    rng = np.random.default_rng(7)
    noise = (rng.integers(-8000, 8000, 16000 * 2)).astype(np.float32) / 32768.0
    stream = np.concatenate(
        [np.zeros(int(1.5 * 16000), dtype=np.float32), noise, np.zeros(int(1.0 * 16000), dtype=np.float32)]
    )
    segs = detect(stream)
    print(f"negative stream: 1.5s silence + 2.0s white noise + 1.0s silence = {len(stream)/16000:.2f}s")
    print(f"segments: {segs}")
    ok = len(segs) == 0
    print("VAD PROBE (negative):", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


def positive_mode():
    path = find_speech()
    speech = to_pcm16k(path)
    dur = len(speech) / 16000
    # 0.4s lead-in silence + speech + 1.5s tail silence (min_silence=0.8)
    stream = np.concatenate(
        [np.zeros(int(0.4 * 16000), dtype=np.float32), speech, np.zeros(int(1.5 * 16000), dtype=np.float32)]
    )
    t0 = time.time()
    segs = detect(stream)
    elapsed = time.time() - t0
    print(f"audio: {os.path.basename(path)} speech={dur:.2f}s stream={len(stream)/16000:.2f}s (vad {elapsed:.2f}s)")
    print(f"segments: {segs}")
    ok = bool(segs)
    if ok:
        first_start, last_end = segs[0][0], segs[-1][1]
        # the voiced span must sit inside the lead-in … speech end window
        ok = abs(first_start - 0.4) <= 0.5 and abs(last_end - (0.4 + dur)) <= 1.0
        print(f"first_start={first_start}s (expect ~0.40)  last_end={last_end}s (expect ~{0.4+dur:.2f})")
    print("VAD PROBE:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


def main():
    if "--expect-none" in sys.argv:
        negative_mode()
    positive_mode()


if __name__ == "__main__":
    main()
