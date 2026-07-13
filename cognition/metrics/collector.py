"""Engineering Metrics collector (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping, Sequence
from typing import Any

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator

METRICS_VERSION = "0.1.0"


class MetricsCollector:
    """Versioned engineering metrics snapshots."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._snapshots: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def snapshot(
        self,
        *,
        experiences: Sequence[Mapping[str, Any]],
        knowledge_count: int,
        capability_count: int,
        research_completed: int,
        research_total: int,
        debt_score: float,
        confidence_records: Sequence[Mapping[str, Any]],
        run_id: str,
        correlation_id: str,
        created_at: str,
    ) -> dict[str, Any]:
        total = len(experiences)
        successes = sum(1 for e in experiences if e.get("outcome") == "success")
        planning_ok = sum(
            1 for e in experiences if e.get("execution_result") in ("succeeded", "partial")
        )
        validation_ok = sum(1 for e in experiences if e.get("validation_result") == "passed")

        exec_rate = successes / total if total else 0.0
        plan_acc = planning_ok / total if total else 0.0
        val_acc = validation_ok / total if total else 0.0

        failure_categories: dict[str, int] = {}
        for exp in experiences:
            if exp.get("outcome") != "success":
                key = str(exp.get("execution_result", "unknown"))
                failure_categories[key] = failure_categories.get(key, 0) + 1

        conf_trend = 0.0
        if confidence_records:
            conf_trend = float(confidence_records[-1].get("delta", 0))

        research_rate = research_completed / research_total if research_total else 0.0
        improvement_rate = min(1.0, knowledge_count / max(1, total))

        record_id = next_id("metrics", self._counter)
        envelope = envelope_base(
            record_id=record_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        metrics: dict[str, Any] = {
            **envelope,
            "metrics_version": METRICS_VERSION,
            "planning_accuracy": round(plan_acc, 4),
            "validation_accuracy": round(val_acc, 4),
            "execution_success_rate": round(exec_rate, 4),
            "failure_categories": failure_categories,
            "knowledge_growth_count": knowledge_count,
            "capability_growth_count": capability_count,
            "research_completion_rate": round(research_rate, 4),
            "technical_debt_score": debt_score,
            "confidence_trend": conf_trend,
            "improvement_rate": round(improvement_rate, 4),
        }
        self._validator.validate("engineering-metrics", metrics)
        self._snapshots.append(metrics)
        return metrics

    def history(self) -> tuple[dict[str, Any], ...]:
        return tuple(self._snapshots)
