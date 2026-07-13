"""Learning Manager — controlled learning pipeline (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from typing import Any, Literal

from cognition._helpers import envelope_base, next_id
from cognition.interfaces.types import KnowledgeState
from core.contracts.validation import ContractValidator

PromotionState = Literal["hypothesis", "experiment", "validated", "rule", "capability"]

_STATE_ORDER: dict[KnowledgeState, int] = {
    "observation": 0,
    "hypothesis": 1,
    "experiment": 2,
    "validated": 3,
    "rule": 4,
    "capability": 5,
}

_MIN_CONFIDENCE = 60


class LearningManager:
    """Observation → Experience → Reflection → Knowledge Proposal → Validation → Approval."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._proposals: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def propose_from_reflection(
        self,
        reflection: Mapping[str, Any],
        *,
        current_state: KnowledgeState = "observation",
        proposed_state: PromotionState = "hypothesis",
        confidence: int = 50,
    ) -> dict[str, Any] | None:
        """Create a knowledge proposal; returns None if learning without evidence."""
        if not reflection.get("research_recommended") and reflection.get("assumptions_wrong") == []:
            return None
        evidence = list(reflection.get("assumptions_wrong", [])) + list(
            reflection.get("surprises", [])
        )
        if not evidence:
            evidence = [str(reflection.get("summary", "reflection produced no evidence"))]
        if confidence < _MIN_CONFIDENCE and proposed_state != "hypothesis":
            return None

        proposal_id = next_id("kprop", self._counter)
        envelope = envelope_base(
            record_id=proposal_id,
            run_id=str(reflection["run_id"]),
            correlation_id=str(reflection["correlation_id"]),
            created_at=str(reflection["created_at"]),
        )
        proposal: dict[str, Any] = {
            **envelope,
            "title": f"Knowledge from reflection {reflection['id']}",
            "current_state": current_state,
            "proposed_state": proposed_state,
            "evidence": evidence[:10],
            "confidence": confidence,
            "traceability": [f"reflection:{reflection['id']}"],
            "validation_plan": ["Reproduce execution and confirm reflection findings"],
            "approval_state": "pending",
            "source_reflection_id": str(reflection["id"]),
        }
        self._validator.validate("knowledge-proposal", proposal)
        self._proposals.append(proposal)
        return proposal

    def approve(self, proposal_id: str) -> dict[str, Any]:
        """Human-equivalent approval gate; learning without validation is prohibited."""
        proposal = self._get(proposal_id)
        if proposal["approval_state"] != "pending":
            raise ValueError(f"proposal not pending: {proposal_id}")
        if proposal["confidence"] < _MIN_CONFIDENCE and proposal["proposed_state"] != "hypothesis":
            raise ValueError("confidence below threshold for proposed promotion")
        current_state = proposal["current_state"]
        proposed_state = proposal["proposed_state"]
        if _STATE_ORDER[proposed_state] <= _STATE_ORDER[current_state]:
            raise ValueError("proposed_state must advance the knowledge lifecycle")
        updated = {**proposal, "approval_state": "approved"}
        self._replace(proposal_id, updated)
        return updated

    def list_proposals(self) -> tuple[dict[str, Any], ...]:
        return tuple(self._proposals)

    def _get(self, proposal_id: str) -> dict[str, Any]:
        for proposal in self._proposals:
            if proposal["id"] == proposal_id:
                return proposal
        raise KeyError(proposal_id)

    def _replace(self, proposal_id: str, updated: dict[str, Any]) -> None:
        self._proposals = [updated if p["id"] == proposal_id else p for p in self._proposals]
