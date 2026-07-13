"""Confidence Calibration — evidence-driven convergence (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from typing import Any, Literal

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator

_SUCCESS_DELTA = 3
_FAILURE_DELTA = -8
_MAX_CONFIDENCE = 95  # never jump to 100%


class ConfidenceCalibrator:
    """Gradual confidence adjustment with append-only history."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._current: dict[str, int] = {}
        self._history: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def current(self, subject: str) -> int:
        return self._current.get(subject, 50)

    def calibrate(
        self,
        *,
        subject: str,
        outcome: Literal["success", "failure", "partial"],
        evidence: tuple[str, ...],
        run_id: str,
        correlation_id: str,
        created_at: str,
    ) -> dict[str, Any]:
        previous = self.current(subject)
        if outcome == "success":
            delta = _SUCCESS_DELTA
        elif outcome == "failure":
            delta = _FAILURE_DELTA
        else:
            delta = -2
        new = max(0, min(_MAX_CONFIDENCE, previous + delta))
        reason = f"Outcome {outcome} adjusted confidence by {delta} (cap {_MAX_CONFIDENCE})."

        record_id = next_id("conf", self._counter)
        envelope = envelope_base(
            record_id=record_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        record: dict[str, Any] = {
            **envelope,
            "subject": subject,
            "previous_confidence": previous,
            "new_confidence": new,
            "delta": new - previous,
            "reason": reason,
            "evidence": list(evidence) if evidence else ["outcome recorded"],
            "outcome": outcome,
        }
        self._validator.validate("confidence-calibration", record)
        self._current[subject] = new
        self._history.append(record)
        return record

    def history(self, subject: str | None = None) -> tuple[dict[str, Any], ...]:
        if subject is None:
            return tuple(self._history)
        return tuple(r for r in self._history if r["subject"] == subject)
