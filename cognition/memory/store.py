"""Engineering Memory — permanent traceable store (Phase 3 kernel)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Literal

MemoryCategory = Literal[
    "decision",
    "lesson",
    "experiment",
    "performance",
    "validation",
    "capability",
    "confidence",
    "knowledge",
]


class EngineeringMemory:
    """Append-only categorized memory with traceability."""

    def __init__(self) -> None:
        self._entries: list[dict[str, Any]] = []

    def record(
        self,
        *,
        category: MemoryCategory,
        subject: str,
        content: Mapping[str, Any],
        traceability: tuple[str, ...],
    ) -> str:
        entry_id = f"mem-{len(self._entries) + 1:05d}"
        entry = {
            "id": entry_id,
            "category": category,
            "subject": subject,
            "content": dict(content),
            "traceability": list(traceability),
        }
        self._entries.append(entry)
        return entry_id

    def query(self, *, category: MemoryCategory | None = None) -> tuple[dict[str, Any], ...]:
        if category is None:
            return tuple(self._entries)
        return tuple(e for e in self._entries if e["category"] == category)

    def count(self) -> int:
        return len(self._entries)
