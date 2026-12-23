#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Free-provider-discovery — evidence probe (panel roles 1, 3 and 4).

Answers, for every candidate in candidates.json and from THIS machine:

  1. reachability   — does GET {catalog} answer, how fast, how many models?
  2. protocol       — does a real POST {chat} return assistant *text* (not just
                      a reasoning trace), and does the body look OpenAI-shaped?
  3. model liveness — which ids of the row's priority ladder are still alive
                      (a 400/404/410 with model_unavailable/EOL/gone kills one id,
                      not the whole row).

It only collects EVIDENCE. Turning evidence into accept/reject is verdict.py's
job (panel roles 2, 4 and 5 — see ../SKILL.md).

Stdlib only (urllib) on purpose: this has to run on the owner's desktop, on the
relay box and on a bare CI image without `pip install requests`.

Usage:
  python probe_providers.py                     # probe every candidate, keyless
  python probe_providers.py --only pollinations,kilo
  python probe_providers.py --keys PATH         # extra keys file (see below)
  python probe_providers.py --timeout 20

Keys (optional) are read from, in this order:
  --keys PATH  →  $DS_PROBE_KEYS  →  <repo>/wordpress-plugins/deadalus-studio-ai/relay/relay.json
Both accept {"providers": [{"id": "...", "keys": ["..."]}]}; relay.json also
carries the live site credentials, so it is read only, never written.
"""
import argparse
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
REPO = HERE.parents[3]
PLUGIN = REPO / "wordpress-plugins" / "deadalus-studio-ai"

CTX = ssl.create_default_context()
UA = "deadalus-free-provider-probe/1.0"
PING = "Reply with exactly: PONG"
SPACING = 0.35  # polite pause between two candidates: free tiers are rate limited


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def request(url, method="GET", body=None, key="", timeout=20):
    """One HTTP call. Returns (status, latency_ms, text, error)."""
    headers = {"User-Agent": UA, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if key:
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
            raw = resp.read(200_000).decode("utf-8", "replace")
            return resp.status, int((time.time() - t0) * 1000), raw, ""
    except urllib.error.HTTPError as exc:
        try:
            raw = exc.read(20_000).decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            raw = ""
        return exc.code, int((time.time() - t0) * 1000), raw, ""
    except Exception as exc:  # noqa: BLE001
        return 0, int((time.time() - t0) * 1000), "", "%s: %s" % (type(exc).__name__, exc)


def snippet(text, n=200):
    return " ".join((text or "").split())[:n]


def chat_url(row):
    base = (row.get("base_url") or "").rstrip("/")
    path = row.get("chat_path", "/chat/completions")
    if path == "":
        return base
    return base + "/" + path.lstrip("/")


def catalog_url(row):
    return row.get("catalog_url") or ""


def read_models(raw):
    """Model ids out of the several catalog shapes gateways use."""
    try:
        data = json.loads(raw)
    except Exception:  # noqa: BLE001
        return []
    items = None
    if isinstance(data, dict):
        for k in ("data", "models", "result", "tags"):
            if isinstance(data.get(k), list):
                items = data[k]
                break
    elif isinstance(data, list):
        items = data
    ids = []
    for m in items or []:
        if isinstance(m, str):
            ids.append(m)
        elif isinstance(m, dict):
            mid = m.get("id") or m.get("name") or m.get("model")
            if mid:
                ids.append(str(mid))
    return ids


def classify_reply(status, raw, latency):
    """Protocol review of one chat response."""
    out = {
        "http": status,
        "latency_ms": latency,
        "content": "",
        "reasoning": "",
        "reasoning_only": False,
        "tool_calls": 0,
        "shape": "",
        "error_code": "",
        "error_message": "",
        "snippet": snippet(raw),
    }
    if not raw:
        return out
    try:
        data = json.loads(raw)
    except Exception:  # noqa: BLE001
        return out
    # Some gateways wrap the error in a one-element list (`[{ "error": {...} }]`),
    # which used to leave error_code/error_message empty and made a key problem
    # look like a dead model.
    if isinstance(data, list) and data and isinstance(data[0], dict):
        data = data[0]
    if not isinstance(data, dict):
        return out
    err = data.get("error")
    if isinstance(err, dict):
        out["error_code"] = str(err.get("code") or err.get("type") or "")
        out["error_message"] = str(err.get("message") or "")[:220]
    elif isinstance(err, str):
        out["error_message"] = err[:220]
    if not out["error_message"] and isinstance(data.get("message"), str):
        out["error_message"] = data["message"][:220]
    if not out["error_message"] and isinstance(data.get("detail"), str):
        out["error_message"] = data["detail"][:220]
    choices = data.get("choices")
    if isinstance(choices, list) and choices:
        ch = choices[0] if isinstance(choices[0], dict) else {}
        if "delta" in ch and isinstance(ch["delta"], dict):
            msg = ch["delta"]
            out["shape"] = "openai.delta"
        else:
            msg = ch.get("message") if isinstance(ch.get("message"), dict) else {}
            out["shape"] = "openai.message"
        if isinstance(msg.get("content"), str):
            out["content"] = msg["content"].strip()
        for k in ("reasoning", "reasoning_content", "thinking"):
            if isinstance(msg.get(k), str) and msg[k].strip():
                out["reasoning"] += msg[k].strip()
        tcs = msg.get("tool_calls")
        if isinstance(tcs, list):
            out["tool_calls"] = len(tcs)
    if not out["shape"] and isinstance(data.get("content"), list):
        out["shape"] = "anthropic"
    if not out["content"] and out["reasoning"]:
        out["reasoning_only"] = True
    return out


def probe_chat(row, model, key, timeout):
    body = {
        "model": model,
        "messages": [{"role": "user", "content": PING}],
        "max_tokens": 32,
        "stream": False,
    }
    status, latency, raw, err = request(chat_url(row), "POST", body, key, timeout)
    out = classify_reply(status, raw, latency)
    if err:
        out["error_message"] = out["error_message"] or err
    return out


MODEL_DEAD_HINTS = ("model_unavailable", "not_found", "end of life", "end_of_life",
                    "gone", "decommission", "no longer available", "does not exist",
                    "invalid model", "unknown model", "model_not_found",
                    "paid_model_auth_required")


def looks_model_dead(reply):
    if reply["http"] not in (400, 404, 410):
        return False
    blob = (reply.get("error_code", "") + " " + reply.get("error_message", "")).lower()
    return any(h in blob for h in MODEL_DEAD_HINTS)


def probe_ladder(row, key, timeout, limit=3):
    """Walk the model ladder of a row; return (best_reply, per-model results)."""
    results = []
    best = None
    for model in (row.get("models") or [])[:limit]:
        r = probe_chat(row, model, key, timeout)
        r["model"] = model
        results.append(r)
        if r["http"] == 200 and r["content"]:
            best = r
            break
        if not looks_model_dead(r) and r["http"] not in (0,):
            # Row-level failure (401/403/429/…): the ladder cannot fix it.
            best = best or r
            break
        if best is None:
            best = r
        time.sleep(0.3)
    return best, results


def load_keys(path_arg, candidates):
    """id -> [keys] out of --keys / $DS_PROBE_KEYS / relay.json."""
    out = {}
    path = path_arg or os.environ.get("DS_PROBE_KEYS", "")
    if not path:
        cand = PLUGIN / "relay" / "relay.json"
        if cand.is_file():
            path = str(cand)
    if not path or not os.path.isfile(path):
        return out
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception as exc:  # noqa: BLE001
        print("  (keys file unreadable: %s)" % exc)
        return out
    for row in data.get("providers") or []:
        pid = row.get("id")
        if not pid:
            continue
        keys = [k for k in (row.get("keys") or []) if k]
        if keys:
            out[pid] = keys
    print("  keys loaded for:", ", ".join(sorted(out)) or "(none)")
    return out


def probe_one(row, keys, timeout):
    cid = row["id"]
    key = (keys.get(cid) or [""])[0]
    ev = {"id": cid, "probed_at": now_iso(), "vantage": "desktop"}

    curl = catalog_url(row)
    if curl:
        status, latency, raw, err = request(curl, "GET", None, "", timeout)
        ev["catalog"] = {
            "url": curl,
            "http": status,
            "latency_ms": latency,
            "count": 0,
            "sample": [],
            "error_message": err or snippet(raw, 140),
        }
        ids = read_models(raw)
        ev["catalog"]["count"] = len(ids)
        ev["catalog"]["sample"] = ids[:8]
    else:
        ev["catalog"] = {"url": "", "http": 0, "latency_ms": 0, "count": 0, "sample": [],
                         "error_message": "no catalog url"}

    best, ladder = probe_ladder(row, "", timeout)
    ev["keyless"] = {"attempts": ladder, "best": best}

    if key:
        best_k, ladder_k = probe_ladder(row, key, timeout)
        ev["keyed"] = {"attempts": ladder_k, "best": best_k, "key_tail": key[-4:]}
    else:
        ev["keyed"] = None
    return ev


def main():
    ap = argparse.ArgumentParser(description="probe free provider candidates")
    ap.add_argument("--only", default="", help="comma list of candidate ids")
    ap.add_argument("--keys", default="", help="keys file (default relay/relay.json)")
    ap.add_argument("--timeout", type=float, default=20.0)
    ap.add_argument("--out", default="", help="raw dump path (default verdicts/raw-<ts>.json)")
    args = ap.parse_args()

    with open(HERE / "candidates.json", encoding="utf-8") as fh:
        registry = json.load(fh)["candidates"]
    only = [x.strip() for x in args.only.split(",") if x.strip()]
    rows = [r for r in registry if not only or r["id"] in only]
    keys = load_keys(args.keys, rows)

    print("probing %d candidate(s) from %s\n" % (len(rows), os.name == "nt" and "desktop(Win)" or "desktop"))
    print("%-18s %-22s %-24s %s" % ("id", "catalog", "keyless chat", "keyed chat"))
    print("-" * 92)

    out = []
    for row in rows:
        ev = probe_one(row, keys, args.timeout)
        out.append(ev)
        cat = ev["catalog"]
        kl = (ev["keyless"]["best"] or {})
        kd = (ev["keyed"] or {}).get("best") if ev.get("keyed") else None

        def line(r):
            if not r:
                return "-"
            if r.get("http") == 200 and r.get("content"):
                return "200 %dms '%s'" % (r["latency_ms"], r["content"][:26])
            if r.get("http") == 200:
                return "200 %dms reasoning-only" % r["latency_ms"]
            return "%s %s" % (r.get("http"), (r.get("error_message") or r.get("snippet") or "")[:22])

        print("%-18s %-22s %-24s %s" % (
            row["id"],
            "%s %dms ids=%d" % (cat["http"], cat["latency_ms"], cat["count"]),
            line(kl),
            line(kd),
        ))
        sys.stdout.flush()
        time.sleep(SPACING)

    stamp = time.strftime("%Y%m%d-%H%M%S")
    verdicts_dir = SKILL / "verdicts"
    verdicts_dir.mkdir(parents=True, exist_ok=True)
    dump = Path(args.out) if args.out else verdicts_dir / ("raw-%s.json" % stamp)
    payload = {
        "schema": 1,
        "generated_at": now_iso(),
        "vantage": "desktop",
        "tool": "free-provider-discovery/scripts/probe_providers.py",
        "candidates": rows,
        "evidence": out,
    }
    with open(dump, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=1)
    print("\nraw evidence -> %s" % dump.relative_to(REPO).as_posix())
    return 0


if __name__ == "__main__":
    sys.exit(main())
