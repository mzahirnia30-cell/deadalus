"""Deterministic canonical JSON serialization.

Canonical form: sorted keys, compact separators, UTF-8 text (no ASCII
escaping). Identical values always serialize to identical bytes, which makes
envelopes diffable, hashable, and safe to compare in tests.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def canonical_dumps(value: Any) -> str:
    """Serialize ``value`` to canonical JSON text."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def load_json(path: Path) -> Any:
    """Load a JSON document from ``path`` (UTF-8)."""
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def dump_json(path: Path, value: Any) -> None:
    """Write ``value`` to ``path`` in canonical form with a trailing newline."""
    path.write_text(canonical_dumps(value) + "\n", encoding="utf-8")
