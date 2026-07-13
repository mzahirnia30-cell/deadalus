"""Lifecycle, temporal, and error-state semantic validation (Phase 2).

Two deterministic surfaces:

* :func:`validate_plan_lifecycle` — pre-execution rules the schema cannot
  express: every task starts ``PENDING`` and no task/action is created before
  its plan (temporal consistency).
* :class:`TraceLifecycleValidator` — execution-trace rules: monotonic logical
  sequence, plan bracketing, one terminal event per task, dependency ordering,
  mandatory error detail on failures, and final-state consistency.

Both reuse :class:`~core.validation.semantic.SemanticIssue` so findings from all
validation layers aggregate uniformly. See ADR-0008 (seam) and ADR-0012.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any

from core.validation.semantic import SemanticIssue, SemanticValidationResult

_TERMINAL_TASK_EVENTS = frozenset({"task_succeeded", "task_failed", "task_skipped"})
_FAILURE_EVENTS = frozenset({"action_failed", "task_failed", "plan_failed"})


def _sort(issues: list[SemanticIssue]) -> tuple[SemanticIssue, ...]:
    return tuple(sorted(set(issues), key=lambda i: (i.code, i.location, i.message)))


def _parse_ts(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def _as_mappings(value: Any) -> list[Mapping[str, Any]]:
    if isinstance(value, (str, bytes)) or not isinstance(value, Sequence):
        return []
    return [item for item in value if isinstance(item, Mapping)]


def validate_plan_lifecycle(plan: Mapping[str, Any]) -> tuple[SemanticIssue, ...]:
    """Pre-execution lifecycle and temporal consistency findings for a plan."""
    issues: list[SemanticIssue] = []
    plan_ts = _parse_ts(plan.get("created_at"))

    for index, task in enumerate(_as_mappings(plan.get("tasks"))):
        state = task.get("state")
        if state != "PENDING":
            issues.append(
                SemanticIssue(
                    "invalid_initial_state",
                    f"tasks[{index}]",
                    f"task {task.get('id')!r} must start in state 'PENDING', got {state!r}",
                )
            )
        task_ts = _parse_ts(task.get("created_at"))
        if plan_ts is not None and task_ts is not None and task_ts < plan_ts:
            issues.append(
                SemanticIssue(
                    "temporal_inconsistency",
                    f"tasks[{index}]",
                    f"task {task.get('id')!r} created before its plan",
                )
            )

    for index, action in enumerate(_as_mappings(plan.get("actions"))):
        action_ts = _parse_ts(action.get("created_at"))
        if plan_ts is not None and action_ts is not None and action_ts < plan_ts:
            issues.append(
                SemanticIssue(
                    "temporal_inconsistency",
                    f"actions[{index}]",
                    f"action {action.get('id')!r} created before its plan",
                )
            )
    return _sort(issues)


class TraceLifecycleValidator:
    """Validate the lifecycle consistency of an execution trace."""

    def validate(
        self, trace: Mapping[str, Any], *, plan: Mapping[str, Any] | None = None
    ) -> SemanticValidationResult:
        issues = self.validate_trace(trace, plan=plan)
        return SemanticValidationResult(ok=not issues, issues=issues)

    def validate_trace(
        self, trace: Mapping[str, Any], *, plan: Mapping[str, Any] | None = None
    ) -> tuple[SemanticIssue, ...]:
        issues: list[SemanticIssue] = []
        events = _as_mappings(trace.get("events"))

        issues.extend(self._sequence_issues(events))
        issues.extend(self._bracketing_issues(events))
        issues.extend(self._task_lifecycle_issues(events))
        issues.extend(self._error_detail_issues(events))
        issues.extend(self._final_state_issues(trace, events))
        if plan is not None:
            issues.extend(self._dependency_issues(events, plan))
        return _sort(issues)

    def _sequence_issues(self, events: list[Mapping[str, Any]]) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        previous = -1
        for index, event in enumerate(events):
            seq = event.get("seq")
            if not isinstance(seq, int) or seq <= previous:
                issues.append(
                    SemanticIssue(
                        "non_monotonic_seq",
                        f"events[{index}]",
                        f"seq {seq!r} does not strictly increase (previous {previous})",
                    )
                )
            if isinstance(seq, int):
                previous = max(previous, seq)
        return issues

    def _bracketing_issues(self, events: list[Mapping[str, Any]]) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        if not events:
            issues.append(SemanticIssue("lifecycle_order", "events", "trace has no events"))
            return issues
        if events[0].get("event_type") != "plan_started":
            issues.append(
                SemanticIssue("lifecycle_order", "events[0]", "first event must be 'plan_started'")
            )
        last = events[-1].get("event_type")
        if last not in ("plan_succeeded", "plan_failed"):
            issues.append(
                SemanticIssue(
                    "lifecycle_order",
                    f"events[{len(events) - 1}]",
                    "last event must be 'plan_succeeded' or 'plan_failed'",
                )
            )
        return issues

    def _task_lifecycle_issues(self, events: list[Mapping[str, Any]]) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        terminal: dict[str, str] = {}
        started: set[str] = set()
        for index, event in enumerate(events):
            event_type = str(event.get("event_type", ""))
            task_id = event.get("task_id")
            if not isinstance(task_id, str):
                continue
            if task_id in terminal and event_type.startswith(("task_", "action_")):
                issues.append(
                    SemanticIssue(
                        "lifecycle_order",
                        f"events[{index}]",
                        f"event {event_type!r} for task {task_id!r} after its "
                        f"terminal event {terminal[task_id]!r}",
                    )
                )
                continue
            if event_type == "task_started":
                if task_id in started:
                    issues.append(
                        SemanticIssue(
                            "lifecycle_order",
                            f"events[{index}]",
                            f"task {task_id!r} started more than once",
                        )
                    )
                started.add(task_id)
            elif event_type in _TERMINAL_TASK_EVENTS:
                if event_type != "task_skipped" and task_id not in started:
                    issues.append(
                        SemanticIssue(
                            "lifecycle_order",
                            f"events[{index}]",
                            f"task {task_id!r} reached {event_type!r} without starting",
                        )
                    )
                terminal[task_id] = event_type
        return issues

    def _error_detail_issues(self, events: list[Mapping[str, Any]]) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        for index, event in enumerate(events):
            event_type = event.get("event_type")
            if event_type in _FAILURE_EVENTS:
                detail = event.get("detail")
                if not isinstance(detail, Mapping) or not detail:
                    issues.append(
                        SemanticIssue(
                            "missing_error_detail",
                            f"events[{index}]",
                            f"failure event {event_type!r} must carry a non-empty detail object",
                        )
                    )
        return issues

    def _final_state_issues(
        self, trace: Mapping[str, Any], events: list[Mapping[str, Any]]
    ) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        final_state = trace.get("final_state")
        last = events[-1].get("event_type") if events else None
        expected = {"plan_succeeded": "SUCCEEDED", "plan_failed": "FAILED"}.get(str(last))
        if expected is not None and final_state != expected:
            issues.append(
                SemanticIssue(
                    "final_state_mismatch",
                    "final_state",
                    f"final_state {final_state!r} does not match last event {last!r}",
                )
            )
        any_task_failed = any(e.get("event_type") == "task_failed" for e in events)
        if any_task_failed and final_state == "SUCCEEDED":
            issues.append(
                SemanticIssue(
                    "final_state_mismatch",
                    "final_state",
                    "trace contains a failed task but final_state is 'SUCCEEDED'",
                )
            )
        return issues

    def _dependency_issues(
        self, events: list[Mapping[str, Any]], plan: Mapping[str, Any]
    ) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        depends_on: dict[str, tuple[str, ...]] = {}
        for task in _as_mappings(plan.get("tasks")):
            tid = task.get("id")
            deps = task.get("depends_on", [])
            if isinstance(tid, str) and isinstance(deps, Sequence):
                depends_on[tid] = tuple(d for d in deps if isinstance(d, str))

        succeeded: set[str] = set()
        for index, event in enumerate(events):
            event_type = event.get("event_type")
            task_id = event.get("task_id")
            if not isinstance(task_id, str):
                continue
            if event_type == "task_started":
                for dep in depends_on.get(task_id, ()):
                    if dep not in succeeded:
                        issues.append(
                            SemanticIssue(
                                "dependency_violation",
                                f"events[{index}]",
                                f"task {task_id!r} started before dependency {dep!r} succeeded",
                            )
                        )
            elif event_type == "task_succeeded":
                succeeded.add(task_id)
        return issues
