"""Improvement Proposals — never auto-applied (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from typing import Any

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator


class ImprovementProposalEngine:
    """Create improvement proposals; DAEDALUS never modifies itself automatically."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._proposals: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def propose(
        self,
        *,
        title: str,
        evidence: tuple[str, ...],
        expected_benefit: str,
        risk_analysis: str,
        validation_plan: tuple[str, ...],
        implementation_recommendation: str,
        subsystem: str,
        run_id: str,
        correlation_id: str,
        created_at: str,
    ) -> dict[str, Any]:
        proposal_id = next_id("iprop", self._counter)
        envelope = envelope_base(
            record_id=proposal_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        proposal: dict[str, Any] = {
            **envelope,
            "title": title,
            "evidence": list(evidence),
            "expected_benefit": expected_benefit,
            "risk_analysis": risk_analysis,
            "validation_plan": list(validation_plan),
            "approval_state": "pending",
            "implementation_recommendation": implementation_recommendation,
            "subsystem": subsystem,
        }
        self._validator.validate("improvement-proposal", proposal)
        self._proposals.append(proposal)
        return proposal

    def from_meta_cognition(
        self, report: Mapping[str, Any], *, created_at: str
    ) -> dict[str, Any] | None:
        priorities = report.get("improvement_priorities", [])
        if not priorities:
            return None
        return self.propose(
            title=f"Address: {priorities[0]}",
            evidence=tuple(str(u) for u in report.get("unknown_items", [])[:3]),
            expected_benefit="Reduce uncertainty and technical debt",
            risk_analysis="Low if validated incrementally",
            validation_plan=("Re-run affected gate", "Add regression test"),
            implementation_recommendation=priorities[0],
            subsystem="platform",
            run_id=str(report["run_id"]),
            correlation_id=str(report["correlation_id"]),
            created_at=created_at,
        )

    def list_proposals(self) -> tuple[dict[str, Any], ...]:
        return tuple(self._proposals)
