"""Kilo gateway enrichment: spec rows -> normalized attributes + short description.

Uses the OpenAI-compatible ``/chat/completions`` endpoint (``PORTER_LLM_*`` env
wins over ``config.json llm`` — same rule as every other credential). Results
are cached per content hash in SQLite so each spec is enriched once, not every
run. Never raises for network issues: failure means "keep the rule-based spec".
"""

from __future__ import annotations

import hashlib
import json
import re
import time

KILO_SYSTEM = (
    "You normalize e-commerce product specs for a Persian WooCommerce store. "
    "Reply ONLY with a JSON object using these optional keys: "
    "attributes (object fa-name -> clean value), short_intro (one Persian sentence), "
    "category_hint (store category name or empty). "
    "Clean values: strip marketing fluff, keep numbers+units. No markdown."
)


def spec_hash(spec_fields: list[dict], title: str = "") -> str:
    blob = (title or "") + "|" + json.dumps(spec_fields or [], ensure_ascii=False,
                                            sort_keys=True)
    return hashlib.sha1(blob.encode("utf-8")).hexdigest()


def enrich_spec(title: str, spec_fields: list[dict], description: str,
                llm_cfg, timeout: int = 60) -> dict:
    """Ask the Kilo gateway to normalize a spec; {} on any failure/disabled."""
    if (llm_cfg is None or not getattr(llm_cfg, "enabled", False)
            or not getattr(llm_cfg, "base_url", "")):
        return {}
    try:
        import requests
    except ImportError:
        return {}
    rows = [{"name": r.get("name"), "value": r.get("value")}
            for r in (spec_fields or []) if isinstance(r, dict)]
    if not rows and not description:
        return {}
    user = (f"Product: {title}\nSpecs: {json.dumps(rows, ensure_ascii=False)[:3000]}\n"
            f"Description: {(description or '')[:1500]}")
    headers = {"Content-Type": "application/json"}
    if getattr(llm_cfg, "api_key", ""):
        headers["Authorization"] = f"Bearer {llm_cfg.api_key}"
    try:
        resp = requests.post(
            llm_cfg.base_url.rstrip("/") + "/chat/completions",
            json={"model": getattr(llm_cfg, "model", "") or "kilo-auto",
                  "temperature": 0,
                  "messages": [{"role": "system", "content": KILO_SYSTEM},
                               {"role": "user", "content": user}]},
            headers=headers, timeout=timeout)
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
    except Exception:
        return {}
    m = re.search(r"\{.*\}", content, flags=re.S)
    if not m:
        return {}
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return {}
    out: dict = {}
    attrs = data.get("attributes")
    if isinstance(attrs, dict) and attrs:
        out["attributes"] = {str(k).strip(): str(v).strip() for k, v in attrs.items()
                             if str(k).strip() and str(v).strip()}
    if isinstance(data.get("short_intro"), str) and data["short_intro"].strip():
        out["short_intro"] = data["short_intro"].strip()
    if isinstance(data.get("category_hint"), str) and data["category_hint"].strip():
        out["category_hint"] = data["category_hint"].strip()
    return out


SCHEMA = """
CREATE TABLE IF NOT EXISTS spec_cache (
  hash TEXT PRIMARY KEY,
  title TEXT DEFAULT '',
  enriched TEXT NOT NULL DEFAULT '{}',
  created_at TEXT
);
"""


def ensure_schema(db) -> None:
    db.execute(SCHEMA)
    db.commit()


def cached_enrichment(db, title: str, spec_fields: list[dict], description: str,
                      llm_cfg) -> tuple[dict, bool]:
    """(enrichment, from_cache). Empty spec or disabled LLM -> ({}, False)."""
    ensure_schema(db)
    if not spec_fields and not description:
        return {}, False
    key = spec_hash(spec_fields, title)
    row = db.execute("SELECT enriched FROM spec_cache WHERE hash=?", (key,)).fetchone()
    if row:
        try:
            return json.loads(row[0] or "{}"), True
        except json.JSONDecodeError:
            pass
    enriched = enrich_spec(title, spec_fields, description, llm_cfg)
    if enriched:
        db.execute(
            "INSERT OR REPLACE INTO spec_cache (hash, title, enriched, created_at)"
            " VALUES (?,?,?,?)",
            (key, title or "",
             json.dumps(enriched, ensure_ascii=False),
             time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))
        db.commit()
    return enriched, False


def apply_enrichment(product, enriched: dict):
    """Fold gateway output into the canonical product (attributes + short intro)."""
    if not enriched:
        return product
    attrs = enriched.get("attributes")
    if isinstance(attrs, dict) and attrs:
        merged = dict(product.attributes or {})
        for k, v in attrs.items():
            merged.setdefault(k, v)
        product.attributes = merged
        specs = list(product.spec_fields or [])
        have = {str(r.get("name")).lower() for r in specs if isinstance(r, dict)}
        for k, v in attrs.items():
            if k.lower() not in have:
                specs.append({"name": k, "value": v})
        product.spec_fields = specs
    intro = enriched.get("short_intro")
    if intro and "product-fields-item" not in (product.short_description or ""):
        product.short_description = intro
    return product
