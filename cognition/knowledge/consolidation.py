"""Knowledge Consolidation Pipeline (Phase 3 kernel)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from cognition.interfaces.types import KnowledgeState

_PROMOTION_PATH: dict[KnowledgeState, KnowledgeState | None] = {
    "observation": "hypothesis",
    "hypothesis": "experiment",
    "experiment": "validated",
    "validated": "rule",
    "rule": "capability",
    "capability": None,
}


class KnowledgeConsolidationPipeline:
    """Promote knowledge through validated states only."""

    def __init__(self) -> None:
        self._entries: dict[str, dict[str, Any]] = {}

    def register(self, proposal: Mapping[str, Any]) -> str:
        """Register an approved proposal as consolidated knowledge."""
        if proposal.get("approval_state") != "approved":
            raise ValueError("only approved proposals may be consolidated")
        entry_id = str(proposal["id"])
        self._entries[entry_id] = {
            "id": entry_id,
            "title": proposal["title"],
            "state": proposal["proposed_state"],
            "confidence": proposal["confidence"],
            "evidence": list(proposal.get("evidence", [])),
            "traceability": list(proposal.get("traceability", [])),
        }
        return entry_id

    def next_state(self, current: KnowledgeState) -> KnowledgeState | None:
        return _PROMOTION_PATH[current]

    def can_promote(
        self,
        entry: Mapping[str, Any],
        *,
        target: KnowledgeState,
        confidence: int,
        evidence_count: int,
    ) -> bool:
        current = entry["state"]
        expected = _PROMOTION_PATH.get(current)
        if expected != target:
            return False
        if confidence < 60 and target not in ("hypothesis", "experiment"):
            return False
        return evidence_count >= 1

    def list_entries(self) -> tuple[dict[str, Any], ...]:
        return tuple(sorted(self._entries.values(), key=lambda e: e["id"]))
