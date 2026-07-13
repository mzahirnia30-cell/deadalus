"""Research Engine integration (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from typing import Any, Literal

from cognition._helpers import envelope_base, next_id
from core.contracts.validation import ContractValidator

Priority = Literal["low", "medium", "high", "critical"]


class ResearchEngine:
    """Convert unknowns into tracked research tasks."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._tasks: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def create_task(
        self,
        *,
        question: str,
        priority: Priority,
        reason: str,
        evidence_needed: tuple[str, ...],
        expected_impact: str,
        confidence: int,
        run_id: str,
        correlation_id: str,
        created_at: str,
        source_report_id: str | None = None,
    ) -> dict[str, Any]:
        task_id = next_id("research", self._counter)
        envelope = envelope_base(
            record_id=task_id,
            run_id=run_id,
            correlation_id=correlation_id,
            created_at=created_at,
        )
        task: dict[str, Any] = {
            **envelope,
            "question": question,
            "priority": priority,
            "reason": reason,
            "evidence_needed": list(evidence_needed),
            "expected_impact": expected_impact,
            "confidence": confidence,
            "status": "open",
        }
        if source_report_id:
            task["source_report_id"] = source_report_id
        self._validator.validate("research-task", task)
        self._tasks.append(task)
        return task

    def from_meta_cognition(
        self, report: Mapping[str, Any], *, created_at: str
    ) -> tuple[dict[str, Any], ...]:
        created: list[dict[str, Any]] = []
        for unknown in report.get("unknown_items", []):
            task = self.create_task(
                question=str(unknown),
                priority="medium",
                reason="Identified by meta-cognition as unknown",
                evidence_needed=("experiment or measurement",),
                expected_impact="Reduce platform uncertainty",
                confidence=40,
                run_id=str(report["run_id"]),
                correlation_id=str(report["correlation_id"]),
                created_at=created_at,
                source_report_id=str(report["id"]),
            )
            created.append(task)
        return tuple(created)

    def complete(self, task_id: str) -> dict[str, Any]:
        task = self._get(task_id)
        updated = {**task, "status": "completed"}
        self._replace(task_id, updated)
        return updated

    def list_tasks(self, *, status: str | None = None) -> tuple[dict[str, Any], ...]:
        if status is None:
            return tuple(self._tasks)
        return tuple(t for t in self._tasks if t.get("status") == status)

    def _get(self, task_id: str) -> dict[str, Any]:
        for task in self._tasks:
            if task["id"] == task_id:
                return task
        raise KeyError(task_id)

    def _replace(self, task_id: str, updated: dict[str, Any]) -> None:
        self._tasks = [updated if t["id"] == task_id else t for t in self._tasks]
