# tts_service.py — DAEDALUS's own voice. edge-tts streamed as JSON-lines over stdio.
#
# Protocol (same shape as stt_service.py):
#   in : {"id": "...", "op": "speak", "text": "...", "voice": "fa"|"en"|"<edge voice id>"}
#   in : {"id": "...", "op": "status"}
#   out: {"id": "...", "type": "audio", "b64": "<mp3 chunk>", "seq": n}   (many, streamed)
#   out: {"id": "...", "type": "end"}                                     (after last chunk)
#   out: {"id": "...", "ok": false, "error": "..."}                       (honest failure)
#
# The point of streaming: playback starts on the first chunk (~2s measured on
# this machine) instead of after the whole sentence. Latency rule: first audio
# fast, silence never — a failure is reported, not swallowed.
#
# Env override for tests: DAEDALUS_TTS_LANG_FA / DAEDALUS_TTS_LANG_EN voice ids.
import asyncio
import base64
import json
import os
import sys

# Windows pipes decode with the LOCALE codec (cp1256/cp1252 + surrogateescape):
# Persian stdin bytes arrive as mojibake with lone surrogates — observed as
# `UnicodeEncodeError: surrogates not allowed` at edge-tts's URL build — and
# Persian TRANSCRIPTS on stdout would crash the write. Own both directions.
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

FA_VOICE = os.environ.get("DAEDALUS_TTS_LANG_FA", "fa-IR-FaridNeural")
EN_VOICE = os.environ.get("DAEDALUS_TTS_LANG_EN", "en-US-GuyNeural")
MAX_CHARS = 4000  # edge-tts practical ceiling per request; split longer text


def _emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _pick_voice(v):
    if v in ("fa", None, ""):
        return FA_VOICE
    if v == "en":
        return EN_VOICE
    return v  # explicit edge voice id


def _segments(text, limit=500):
    """Sentence-grouped segments (<= `limit` chars each).

    Two reasons, both measured/observed on this machine (2026-09-23):
      * one flaky edge-tts response (`NoAudioReceived`) used to kill the WHOLE
        utterance — segmenting scopes a retry to the sentence that failed;
      * first audio arrives after one short segment is synthesized, not after
        the whole reply (the conversation's latency rule: first audio fast).
    """
    parts, cur = [], ""
    for ch in text:
        cur += ch
        if ch in ".!?؟؛" and len(cur.strip()) >= 3:
            parts.append(cur.strip())
            cur = ""
    if cur.strip():
        parts.append(cur.strip())
    merged = []
    for part in parts:
        if len(part) > limit:
            while len(part) > limit:
                merged.append(part[:limit])
                part = part[limit:]
            if part:
                merged.append(part)
        elif merged and len(merged[-1]) + len(part) + 1 <= limit:
            merged[-1] += " " + part
        else:
            merged.append(part)
    return merged or [text]


async def _speak(req):
    text = (req.get("text") or "").strip()
    if not text:
        _emit({"id": req.get("id"), "ok": False, "error": "empty text"})
        return
    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS]
    voice = _pick_voice(req.get("voice"))
    try:
        import edge_tts
    except ImportError as e:
        _emit({"id": req.get("id"), "ok": False, "error": f"edge-tts not installed: {e}"})
        return
    # Segment-at-a-time with per-segment retries. Chunks are buffered until a
    # segment SUCCEEDS, so a retry can never double-speak what already played.
    segs = _segments(text)
    seq = 0
    total = 0
    for si, seg in enumerate(segs):
        last_err = None
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(seg, voice)
                buf = []
                async for chunk in comm.stream():
                    if chunk["type"] == "audio":
                        buf.append(chunk["data"])
                if not buf:
                    raise RuntimeError("NoAudioReceived: empty response for segment")
                for data in buf:
                    _emit({
                        "id": req.get("id"),
                        "type": "audio",
                        "seq": seq,
                        "b64": base64.b64encode(data).decode("ascii"),
                    })
                    seq += 1
                    total += 1
                last_err = None
                break
            except Exception as e:  # noqa: BLE001 — flaky network: retry, then confess
                last_err = f"{type(e).__name__}: {e}"
                await asyncio.sleep(0.4 * (attempt + 1))
        if last_err:
            _emit({
                "id": req.get("id"),
                "ok": False,
                "error": f"segment {si + 1}/{len(segs)} failed after 3 attempts: {last_err}",
            })
            return
    if total == 0:
        _emit({"id": req.get("id"), "ok": False, "error": "no audio returned by edge-tts"})
        return
    _emit({"id": req.get("id"), "type": "end", "seq": seq})


def dispatch(req):
    op = req.get("op")
    if op == "status":
        return {"type": "status", "ok": True, "voice_fa": FA_VOICE, "voice_en": EN_VOICE}
    if op == "ping":
        return None
    if op == "speak":
        try:
            asyncio.run(_speak(req))
        except Exception as e:  # noqa: BLE001
            _emit({"id": req.get("id"), "ok": False, "error": f"{type(e).__name__}: {e}"})
        return None
    return {"id": req.get("id"), "ok": False, "error": f"unknown op {op!r}"}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as e:
            _emit({"id": None, "ok": False, "error": f"bad json line: {e}"})
            continue
        out = dispatch(req)
        if out is not None:
            _emit(out)


if __name__ == "__main__":
    main()
