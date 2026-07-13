"""Append-only Experience Engine (Phase 3 kernel)."""

from __future__ import annotations

import itertools
from collections.abc import Mapping
from typing import Any

from cognition._helpers import envelope_base, next_id
from cognition.interfaces.types import ExecutionSnapshot
from core.contracts.validation import ContractValidator


class ExperienceStore:
    """Immutable append-only experience database."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._records: list[dict[str, Any]] = []
        self._counter = itertools.count(1)

    def append(self, record: Mapping[str, Any]) -> str:
        """Validate and append; returns the record id. Records are never modified."""
        self._validator.validate("experience-record", dict(record))
        record_id = str(record["id"])
        if any(existing["id"] == record_id for existing in self._records):
            raise ValueError(f"duplicate experience id: {record_id}")
        self._records.append(dict(record))
        return record_id

    def list_records(self) -> tuple[dict[str, Any], ...]:
        return tuple(self._records)

    def get(self, record_id: str) -> dict[str, Any] | None:
        for record in self._records:
            if record["id"] == record_id:
                return dict(record)
        return None

    def count(self) -> int:
        return len(self._records)


class ExperienceBuilder:
    """Build contract-valid experience records from versioned interface snapshots."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._counter = itertools.count(1)

    def build(self, snapshot: ExecutionSnapshot) -> dict[str, Any]:
        goal = snapshot.goal
        plan = snapshot.plan
        tasks = plan.get("tasks", [])
        actions = plan.get("actions", [])
        trace = snapshot.trace
        execution_ok = trace is not None and trace.get("final_state") == "SUCCEEDED"
        validation_ok = (
            snapshot.validation_report is not None
            and snapshot.validation_report.get("status") == "PASSED"
        )
        if execution_ok and validation_ok:
            outcome = "success"
            execution_result = "succeeded"
            validation_result = "passed"
        elif execution_ok or validation_ok:
            outcome = "partial"
            execution_result = "partial" if execution_ok else "failed"
            validation_result = "passed" if validation_ok else "failed"
        else:
            outcome = "failure"
            execution_result = "failed"
            validation_result = "failed" if snapshot.validation_report else "skipped"

        record_id = next_id("exp", self._counter)
        envelope = envelope_base(
            record_id=record_id,
            run_id=str(goal.get("run_id", "run-unknown")),
            correlation_id=str(goal.get("correlation_id", "corr-unknown")),
            created_at=str(goal.get("created_at", plan.get("created_at", ""))),
        )
        record: dict[str, Any] = {
            **envelope,
            "execution_id": snapshot.execution_id,
            "goal_id": str(goal.get("id", "")),
            "planner_version": snapshot.planner_version,
            "capability_versions": [
                {"capability_id": cid, "version": ver} for cid, ver in snapshot.capability_versions
            ],
            "task_graph_summary": {
                "task_count": len(tasks) if isinstance(tasks, list) else 0,
                "action_count": len(actions) if isinstance(actions, list) else 0,
                "execution_order": list(snapshot.execution_order),
            },
            "execution_result": execution_result,
            "validation_result": validation_result,
            "confidence": snapshot.confidence,
            "duration_ms": snapshot.duration_ms,
            "errors": list(snapshot.errors),
            "warnings": list(snapshot.warnings),
            "resources": {},
            "observed_behaviour": list(snapshot.observed_behaviour),
            "unexpected_behaviour": list(snapshot.unexpected_behaviour),
            "lessons_learned": [],
            "evidence_links": [],
            "outcome": outcome,
        }
        self._validator.validate("experience-record", record)
        return record
