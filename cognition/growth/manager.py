"""Growth State Manager — dynamic zone classification (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from typing import Any

from cognition._helpers import envelope_base, next_id
from cognition.interfaces.types import GrowthSignals, Zone
from core.contracts.validation import ContractValidator


class GrowthStateManager:
    """Classify engineering state with explainable transitions."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._last_zone: dict[str, Zone] = {}
        self._counter = itertools.count(1)

    def classify(
        self,
        signals: GrowthSignals,
        *,
        run_id: str,
        correlation_id: str,
        created_at: str,
    ) -> dict[str, Any]:
        zone, explanation = self._compute_zone(signals)
        previous = signals.previous_zone or self._last_zone.get(signals.subject)
        transition_reason = None
        if previous and previous != zone:
            transition_reason = (
                f"Zone changed from {previous} to {zone}: confidence={signals.confidence}, "
                f"failure_rate={signals.failure_rate:.2f}, novelty={signals.novelty:.2f}, "
                f"risk={signals.risk_level}."
            )

        record_id = next_id("growth", self._counter)
        envelope = envelope_base(
            record_id=record_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        assessment: dict[str, Any] = {
            **envelope,
            "zone": zone,
            "confidence": signals.confidence,
            "failure_rate": signals.failure_rate,
            "novelty": signals.novelty,
            "risk_level": signals.risk_level,
            "historical_success_rate": signals.historical_success_rate,
            "evidence_strength": signals.evidence_strength,
            "explanation": explanation,
            "subject": signals.subject,
        }
        if previous:
            assessment["previous_zone"] = previous
        if transition_reason:
            assessment["transition_reason"] = transition_reason

        self._validator.validate("growth-state", assessment)
        self._last_zone[signals.subject] = zone
        return assessment

    @staticmethod
    def _compute_zone(signals: GrowthSignals) -> tuple[Zone, str]:
        if signals.risk_level == "critical":
            return "fear", "Critical risk always maps to fear zone."
        if signals.risk_level == "high" and signals.novelty > 0.6:
            return "fear", "High risk combined with high novelty."
        if signals.failure_rate > 0.5:
            return "fear", f"Failure rate {signals.failure_rate:.2f} exceeds 0.5."
        if (
            signals.confidence >= 75
            and signals.historical_success_rate >= 0.8
            and signals.risk_level == "low"
            and signals.novelty < 0.3
        ):
            return "comfort", "High confidence, success history, low risk and novelty."
        if signals.novelty >= 0.5 and signals.risk_level in ("low", "medium"):
            return "growth", "Novel work on manageable risk — growth zone."
        return "learning", "Moderate familiarity; active learning state."
