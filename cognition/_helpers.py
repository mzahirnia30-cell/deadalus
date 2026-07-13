"""Shared helpers for cognitive kernels."""

from __future__ import annotations

import itertools
from typing import Any


def next_id(prefix: str, counter: itertools.count[int]) -> str:
    """Deterministic id generation for in-memory stores."""
    return f"{prefix}-{next(counter):04d}"


def envelope_base(
    *,
    record_id: str,
    run_id: str,
    correlation_id: str,
    created_at: str,
) -> dict[str, Any]:
    """Common envelope header fields for Phase 3 contracts."""
    return {
        "schema_version": "0.1.0",
        "id": record_id,
        "run_id": run_id,
        "correlation_id": correlation_id,
        "created_at": created_at,
    }
