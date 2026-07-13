"""Meta-Cognition Engine — system self-assessment (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping, Sequence
from typing import Any

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator


class MetaCognitionEngine:
    """Evaluate knowns/unknowns; never fabricate answers — unknowns become research."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._counter = itertools.count(1)

    def evaluate(
        self,
        *,
        experiences: Sequence[Mapping[str, Any]],
        reflections: Sequence[Mapping[str, Any]],
        capability_ids: Sequence[str],
        debt_categories: Sequence[str] = (),
        run_id: str,
        correlation_id: str,
        created_at: str,
    ) -> dict[str, Any]:
        known: list[str] = []
        unknown: list[str] = []
        unsupported: list[str] = []

        if experiences:
            last = experiences[-1]
            known.append(f"Last execution outcome: {last.get('outcome')}")
            if last.get("validation_result") == "skipped":
                unknown.append("Observed-state validation was skipped")
        else:
            unknown.append("No execution experience recorded yet")

        for reflection in reflections:
            if reflection.get("research_recommended"):
                unknown.extend(str(r) for r in reflection.get("research_reasons", [])[:3])

        weakest = capability_ids[0] if capability_ids else "none"
        if experiences:
            failures = [e for e in experiences if e.get("outcome") != "success"]
            if failures:
                caps = failures[-1].get("capability_versions", [])
                if caps and isinstance(caps, list):
                    item = caps[0]
                    if isinstance(item, dict):
                        weakest = str(item.get("capability_id", weakest))

        highest_uncertainty = unknown[0] if unknown else "No outstanding unknowns identified"
        priorities: list[str] = []
        if unknown:
            priorities.append("Resolve top unknown via research task")
        if debt_categories:
            priorities.append(f"Reduce debt in: {debt_categories[0]}")

        report_id = next_id("meta", self._counter)
        envelope = envelope_base(
            record_id=report_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        report: dict[str, Any] = {
            **envelope,
            "known_items": known,
            "unknown_items": unknown,
            "weakest_capability": weakest,
            "highest_uncertainty": highest_uncertainty,
            "growing_debt_categories": list(debt_categories),
            "unsupported_assumptions": unsupported,
            "improvement_priorities": priorities,
            "research_task_ids": [],
        }
        self._validator.validate("meta-cognition-report", report)
        return report
