"""Learned per-site extraction profiles.

A profile stores CSS selectors for each field plus a confidence score that is
updated after every run (EWMA over hit/miss observations). Selectors that keep
failing get flagged instead of silently producing empty fields.
"""

from __future__ import annotations

import json
import time
from pathlib import Path

FIELDS = (
    "title",
    "price",
    "sale_price",
    "images",
    "description",
    "categories",
    "brand",
    "availability",
    "rating",
    "sku",
)

ALPHA = 0.3          # EWMA smoothing for confidence
MIN_CONFIDENCE = 0.25  # below this + enough samples -> selector marked unreliable
MIN_SAMPLES = 4


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def profile_path(profiles_dir: Path, site: str) -> Path:
    return Path(profiles_dir) / f"{site}.json"


def default_profile(site: str) -> dict:
    return {
        "site": site,
        "version": 1,
        "selectors": {f: "" for f in FIELDS},
        "attr_hints": {},   # field -> attribute name to read (e.g. images -> src)
        "confidence": {},
        "samples": {},      # field -> {"hits": n, "misses": m}
        "notes": "",
        "updated_at": _now(),
    }


def load_profile(profiles_dir: Path, site: str) -> dict:
    path = profile_path(profiles_dir, site)
    if not path.exists():
        return default_profile(site)
    data = json.loads(path.read_text(encoding="utf-8"))
    base = default_profile(site)
    base.update({k: v for k, v in data.items() if k in base or k in ("selectors",)})
    for f in FIELDS:
        base["selectors"].setdefault(f, "")
        base["confidence"].setdefault(f, None)
        base["samples"].setdefault(f, {"hits": 0, "misses": 0})
    return base


def save_profile(profiles_dir: Path, profile: dict) -> Path:
    profile["updated_at"] = _now()
    path = profile_path(profiles_dir, profile["site"])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(profile, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def set_selector(profile: dict, field: str, selector: str, attr: str = "") -> None:
    profile["selectors"][field] = selector
    if attr:
        profile["attr_hints"][field] = attr
    profile["confidence"][field] = None
    profile["samples"][field] = {"hits": 0, "misses": 0}


def observe(profile: dict, field: str, hit: bool) -> None:
    """Record one selector observation and update the field's confidence."""
    samples = profile.setdefault("samples", {}).setdefault(field, {"hits": 0, "misses": 0})
    if hit:
        samples["hits"] += 1
    else:
        samples["misses"] += 1
    total = samples["hits"] + samples["misses"]
    instant = 1.0 if hit else 0.0
    prev = profile.setdefault("confidence", {}).get(field)
    if prev is None:
        conf = instant
    else:
        conf = ALPHA * instant + (1 - ALPHA) * prev
    profile["confidence"][field] = round(conf, 4)


def confidence(profile: dict, field: str) -> float | None:
    return profile.get("confidence", {}).get(field)


def unreliable_fields(profile: dict) -> list[str]:
    """Selectors with enough samples and low confidence."""
    out = []
    for f in FIELDS:
        if not profile["selectors"].get(f):
            continue
        samples = profile.get("samples", {}).get(f, {"hits": 0, "misses": 0})
        total = samples["hits"] + samples["misses"]
        conf = profile.get("confidence", {}).get(f)
        if total >= MIN_SAMPLES and conf is not None and conf < MIN_CONFIDENCE:
            out.append(f)
    return out
