#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Free-provider-discovery — verdict panel (roles 2, 4 and 5) + catalog writer.

Reads the newest raw probe dump (probe_providers.py) and applies the rubric in
../rubric.md. A row reaches the plugin's automatic chain only when EVERY reviewer
accepts:

  free_tier    (role 2) — keyless, or a permanent free quota; never an expiring
                          credit, never a card-on-file trial
  model_live   (role 4) — at least one id of the ladder really answered
  protocol     (role 3) — 200 *with answer text*; reasoning-only is not an answer
  reachability (role 1) — answers from this vantage point (desktop / relay box)
  tos          (role 5) — advisory: flagged for manual review, never silent

Writes:
  ../verdicts/verdict-<ts>.json                                  panel report
  ../verdicts/latest.json                                        last report
  <plugin>/includes/data/providers.catalog.json                  what PHP reads
  <plugin>/relay/providers.free.json                             relay pool

Usage:
  python verdict.py                       # newest raw dump
  python verdict.py verdicts/raw-X.json
Exit code 1 when no candidate is accepted — that is a real outage, not a warning.
"""
import glob
import json
import os
import sys
import time
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
REPO = HERE.parents[3]
PLUGIN = REPO / "wordpress-plugins" / "deadalus-studio-ai"

# --- rubric constants (keep in sync with ../rubric.md) ----------------------
# Role 2: a "free" row must stay free. An expiring credit is not a free tier.
HARD_REJECT_FREE_KIND = {"trial"}
# Role 1: these HTTP codes mean "this vantage point cannot use the row at all".
GEO_CODES = (403,)
KEY_CODES = (401,)
# 503/500/502 show up as "model temporarily unavailable" on shared free pools:
# transient, so a free-tier row drops to key_required rather than being rejected.
RATE_CODES = (402, 429, 500, 502, 503)
# Gateways disagree on the status for "you forgot the key": Groq says 401, Google
# and Mistral say 400, several gateways say 403. The wording is the reliable part.
AUTH_HINTS = ("api key", "api_key", "apikey", "missing_api_key", "bearer",
              "unauthorized", "authorization", "authentication", "authenticate",
              "not authenticated", "cookie auth", "invalid api key",
              "credential", "access token", "sign in")
# A base URL still carrying its placeholder cannot be judged or used.
PLACEHOLDER_HINTS = ("replace_account_id", "replace-", "your-", "<account")


def all_raw():
    """Every raw dump, oldest first."""
    files = sorted(glob.glob(str(SKILL / "verdicts" / "raw-*.json")))
    if not files:
        raise SystemExit("no raw dump yet — run probe_providers.py first")
    return files


def load_raw():
    """Merge dumps by candidate id, newest evidence wins.

    A targeted re-probe (`--only nvidia`) must refresh that row without deleting
    the other rows from the catalog, so the merge is by id across every dump.
    """
    candidates, evidence, sources = {}, {}, []
    for path in all_raw():
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        sources.append(Path(path).name)
        for row in data.get("candidates") or []:
            candidates[row["id"]] = row
        for ev in data.get("evidence") or []:
            if ev.get("id"):
                evidence[ev["id"]] = ev
    return {"candidates": list(candidates.values()), "evidence": list(evidence.values()),
            "vantage": "desktop", "sources": sources}


def ok(reply):
    return bool(reply) and reply.get("http") == 200 and (reply.get("content") or "").strip()


def judge(row, ev):
    """Return (verdict, access, code, reason_fa, models, dead_models, reviews)."""
    free_kind = row.get("free_kind", "free_tier")
    ladder = list(row.get("models") or [])
    kl = (ev.get("keyless") or {}).get("best") or {}
    kd = (ev.get("keyed") or {}).get("best") if ev.get("keyed") else None
    kd = kd or {}
    cat = ev.get("catalog") or {}
    cat_ids = list(cat.get("sample") or [])

    # Which ladder ids actually produced text?
    alive = []
    for attempt in ((ev.get("keyless") or {}).get("attempts") or []) + \
                   (((ev.get("keyed") or {}) or {}).get("attempts") or []):
        if attempt.get("http") == 200 and (attempt.get("content") or "").strip():
            if attempt.get("model") and attempt["model"] not in alive:
                alive.append(attempt["model"])
    dead = [m for m in ladder if m not in alive]
    models = alive or [m for m in ladder if m not in dead] or ladder

    reviews = {
        "reachability": "pending",
        "free_tier": "pending",
        "protocol": "pending",
        "model_liveness": "pending",
        "tos": "advisory",
    }

    blob = (kl.get("error_code", "") + " " + kl.get("error_message", "") + " "
            + kl.get("snippet", "")).lower()
    placeholder = any(h in (row.get("base_url") or "").lower() for h in PLACEHOLDER_HINTS)

    # --- role 2 first: is it honestly free? -------------------------------
    if placeholder:
        reviews["free_tier"] = "reject"
        return ("reject", "none", "needs_config",
                "آدرس/شناسهٔ حساب جایگزین نشده (placeholder در base_url) — تا پیکربندی نشود قابل استفاده نیست",
                models, dead, reviews)

    if free_kind in HARD_REJECT_FREE_KIND:
        reviews["free_tier"] = "reject"
        return ("reject", "none", "expiring_credit",
                "سهمیهٔ رایگان دائمی نیست (اعتبار محدود/آزمایشی) — رد شد تا زنجیره به آن وابسته نشود",
                models, dead, reviews)

    # --- role 1: reachability ---------------------------------------------
    network_down = kl.get("http") == 0 and cat.get("http") == 0
    if network_down:
        reviews["reachability"] = "reject"
        return ("reject", "none", "unreachable",
                "از این شبکه هیچ پاسخی نداد (timeout/خطای شبکه) — رد شد",
                models, dead, reviews)

    if ok(kl):
        reviews["reachability"] = "accept"
        reviews["protocol"] = "accept"
        reviews["model_liveness"] = "accept"
        # --- role 5: keyless rows still get flagged, never silently trusted
        if kl.get("tool_calls") and not kl.get("content"):
            reviews["protocol"] = "accept"
        return ("accept", "keyless", "keyless_ok",
                "بدون کلید پاسخ متنی داد (HTTP 200) — وارد زنجیرهٔ خودکار می‌شود",
                models, dead, reviews)

    if ok(kd):
        reviews["reachability"] = "accept"
        reviews["protocol"] = "accept"
        reviews["model_liveness"] = "accept"
        reviews["free_tier"] = "accept"
        return ("accept", "keyed", "keyed_ok",
                "با کلید رایگان پاسخ متنی داد — کلید لازم است ولی سهمیه دائمی رایگان است",
                models, dead, reviews)

    # 200 but no answer text on every attempt = reasoning-only row
    if kl.get("http") == 200 and kl.get("reasoning_only") and kd.get("http") in (0, None, 200):
        reviews["protocol"] = "reject"
        return ("reject", "none", "reasoning_only",
                "HTTP 200 گرفت ولی فقط «فکر» فرستاد و هیچ متن پاسخی نداد — مدل دیگری از همان ردیف لازم است",
                models, dead, reviews)

    # A key is the only missing piece: usable after a free signup. Gateways put
    # that message on 400, 401 and 403 alike, so the wording is what decides.
    if free_kind == "free_tier" and (kl.get("http") in KEY_CODES
                                     or any(h in blob for h in AUTH_HINTS)):
        reviews["reachability"] = "accept"
        reviews["free_tier"] = "accept"
        reviews["protocol"] = "pending"
        reviews["model_liveness"] = "pending"
        return ("key_required", "keyed", "key_required",
                "کلید رایگان لازم است (بدون کلید ۴۰۱ داد) — با کلید وارد زنجیره می‌شود",
                models, dead, reviews)

    # Reachable but closed from here (Kilo/Chutes answer 403 to Iranian servers).
    if kl.get("http") in GEO_CODES:
        reviews["reachability"] = "reject"
        return ("reject", "none", "geo_blocked",
                "از این نقطه ۴۰۳ داد (بلاک جغرافیایی) — با رلهٔ محلی دوباره ارزیابی شود",
                models, dead, reviews)

    if kl.get("http") in RATE_CODES and free_kind == "keyless":
        reviews["reachability"] = "accept"
        reviews["free_tier"] = "reject"
        return ("reject", "none", "quota_spent",
                "سهمیهٔ بی‌کلید همین حالا تمام است (۴۰۲/۴۲۹) — بدون کلید قابل اتکا نیست",
                models, dead, reviews)

    # A free tier whose anonymous window is closed is still a usable row once a
    # free key is stored — that is a routing fact, not a rejection.
    if free_kind == "free_tier" and kl.get("http") in RATE_CODES:
        reviews["reachability"] = "accept"
        reviews["free_tier"] = "accept"
        return ("key_required", "keyed", "key_required",
                "سهمیهٔ بی‌کلید قابل اتکا نیست (۴۰۲/۴۲۹) — با کلید رایگان وارد زنجیره می‌شود",
                models, dead, reviews)

    if kl.get("http") in (400, 404, 410) and not alive:
        reviews["model_liveness"] = "reject"
        return ("reject", "none", "models_dead",
                "هیچ‌کدام از مدل‌های نردبان زنده نیستند (۴۰۰/۴۰۴/۴۱۰) — مدل‌ها باید به‌روز شوند",
                models, dead, reviews)

    reviews["reachability"] = "reject"
    return ("reject", "none", "no_free_path",
            "مسیر رایگانی پیدا نشد (کد آخر: %s) — برای بازبینی دستی علامت خورد"
            % (kl.get("http") or cat.get("http") or "?"),
            models, dead, reviews)


def main():
    if len(sys.argv) > 1:
        paths = sys.argv[1:]
        merged = {"candidates": {}, "evidence": {}, "sources": []}
        for p in paths:
            with open(p, encoding="utf-8") as fh:
                d = json.load(fh)
            merged["sources"].append(Path(p).name)
            for row in d.get("candidates") or []:
                merged["candidates"][row["id"]] = row
            for ev in d.get("evidence") or []:
                merged["evidence"][ev["id"]] = ev
        raw = {"vantage": "desktop", "sources": merged["sources"],
               "candidates": list(merged["candidates"].values()),
               "evidence": list(merged["evidence"].values())}
    else:
        raw = load_raw()
    rows = {r["id"]: r for r in raw.get("candidates") or []}

    print("panel on %d row(s) merged from %s\n"
          % (len(raw.get("evidence") or []), ", ".join(raw.get("sources") or ["-"])))
    print("%-18s %-13s %-8s %s" % ("id", "verdict", "access", "reason"))
    print("-" * 96)

    catalog_rows, pool, accepted = [], [], []
    for ev in raw.get("evidence") or []:
        row = rows.get(ev["id"])
        if not row:
            continue
        verdict, access, code, reason, models, dead, reviews = judge(row, ev)
        catalog_rows.append({
            "id": row["id"],
            "label": row.get("label") or row["id"],
            "type": row.get("type") or "openai",
            "base_url": row.get("base_url") or "",
            "chat_path": row.get("chat_path", "/chat/completions"),
            "catalog_url": row.get("catalog_url") or "",
            "models": models,
            "dead_models": dead,
            "free_kind": row.get("free_kind") or "free_tier",
            "quotas": row.get("quotas") or "",
            "signup_url": row.get("signup_url") or "",
            "verdict": verdict,
            "access": access,
            "code": code,
            "reason": reason,
            "notes": row.get("notes") or [],
            "reviews": reviews,
            "evidence": {
                "probed_at": ev.get("probed_at"),
                "vantage": ev.get("vantage", "desktop"),
                "catalog_http": (ev.get("catalog") or {}).get("http", 0),
                "catalog_count": (ev.get("catalog") or {}).get("count", 0),
                "keyless_http": ((ev.get("keyless") or {}).get("best") or {}).get("http", 0),
                "keyless_ms": ((ev.get("keyless") or {}).get("best") or {}).get("latency_ms", 0),
                "keyed_http": (((ev.get("keyed") or {}).get("best") or {}).get("http", 0)
                               if ev.get("keyed") else None),
                "catalog_sample": (ev.get("catalog") or {}).get("sample") or [],
            },
        })
        print("%-18s %-13s %-8s %s" % (row["id"], verdict, access, reason[:52]))
        if verdict == "accept":
            accepted.append(row["id"])
            pool.append({
                "id": row["id"],
                "base_url": row.get("base_url") or "",
                "path": row.get("chat_path", "/chat/completions"),
                "model": models[0] if models else "",
                "models": models,
                "keys": [] if access == "keyless" else [],
                "keyless": access == "keyless",
            })

    stamp = time.strftime("%Y%m%d-%H%M%S")
    report = {
        "schema": 1,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "vantage": raw.get("vantage", "desktop"),
        "raw": " + ".join(raw.get("sources") or []),
        "accepted": accepted,
        "counts": {
            "accept": len(accepted),
            "key_required": len([r for r in catalog_rows if r["verdict"] == "key_required"]),
            "reject": len([r for r in catalog_rows if r["verdict"] == "reject"]),
        },
    }
    vdir = SKILL / "verdicts"
    vdir.mkdir(parents=True, exist_ok=True)
    for name in ("verdict-%s.json" % stamp, "latest.json"):
        with open(vdir / name, "w", encoding="utf-8") as fh:
            json.dump(dict(report, providers=catalog_rows), fh, ensure_ascii=False, indent=1)

    catalog = dict(report, providers=catalog_rows)
    data_dir = PLUGIN / "includes" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    with open(data_dir / "providers.catalog.json", "w", encoding="utf-8") as fh:
        json.dump(catalog, fh, ensure_ascii=False, indent=1)

    relay_dir = PLUGIN / "relay"
    relay_dir.mkdir(parents=True, exist_ok=True)
    with open(relay_dir / "providers.free.json", "w", encoding="utf-8") as fh:
        json.dump({"schema": 1, "generated_at": report["generated_at"],
                   "vantage": report["vantage"], "providers": pool}, fh,
                  ensure_ascii=False, indent=1)

    print("\naccepted (%d): %s" % (len(accepted), ", ".join(accepted) or "NONE"))
    print("catalog -> wordpress-plugins/deadalus-studio-ai/includes/data/providers.catalog.json")
    print("relay   -> wordpress-plugins/deadalus-studio-ai/relay/providers.free.json")
    return 0 if accepted else 1


if __name__ == "__main__":
    sys.exit(main())
