"""Reflection Engine — post-execution analysis (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from typing import Any

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator


class ReflectionEngine:
    """Produce deterministic Reflection Reports from experience records."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._counter = itertools.count(1)

    def reflect(self, experience: Mapping[str, Any]) -> dict[str, Any]:
        """Answer what happened, why, assumptions, surprises, and improvement areas."""
        outcome = str(experience.get("outcome", "failure"))
        errors = experience.get("errors", [])
        unexpected = experience.get("unexpected_behaviour", [])
        confidence = int(experience.get("confidence", 0))

        what = f"Execution {experience.get('execution_id')} ended with outcome={outcome}."
        why = (
            f"execution_result={experience.get('execution_result')}, "
            f"validation_result={experience.get('validation_result')}, "
            f"confidence={confidence}."
        )
        assumptions_correct: list[str] = []
        assumptions_wrong: list[str] = []
        surprises: list[str] = []

        if outcome == "success":
            assumptions_correct.append("Plan compiled and executed without structural failure.")
            if confidence >= 70:
                assumptions_correct.append("Confidence estimate was sufficient for the outcome.")
        else:
            assumptions_wrong.append("Expected full success did not materialize.")
            if errors:
                assumptions_wrong.extend(f"Error observed: {e}" for e in errors[:3])

        if unexpected:
            surprises.extend(str(u) for u in unexpected[:5])

        improvement = {
            "planner": outcome != "success",
            "validation": experience.get("validation_result") != "passed",
            "confidence": confidence < 60,
            "capability": bool(errors),
            "documentation": False,
            "knowledge": outcome != "success",
        }
        research_recommended = bool(assumptions_wrong) or bool(surprises)
        research_reasons = assumptions_wrong + surprises

        report_id = next_id("refl", self._counter)
        envelope = envelope_base(
            record_id=report_id,
            run_id=str(experience["run_id"]),
            correlation_id=str(experience["correlation_id"]),
            created_at=str(experience["created_at"]),
        )
        report: dict[str, Any] = {
            **envelope,
            "experience_id": str(experience["id"]),
            "summary": what,
            "what_happened": what,
            "why": why,
            "assumptions_correct": assumptions_correct,
            "assumptions_wrong": assumptions_wrong,
            "surprises": surprises,
            "improvement_areas": improvement,
            "research_recommended": research_recommended,
            "research_reasons": research_reasons[:10],
        }
        self._validator.validate("reflection-report", report)
        return report
