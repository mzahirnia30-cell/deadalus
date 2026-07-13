"""Deterministic, side-effect-free execution simulator (Phase 2, ADR-0012).

Walks a validated Plan in topological order and produces a contract-valid
``execution-trace`` envelope. Determinism guarantees: logical sequence numbers
(no wall clock — ``created_at`` is inherited from the plan), sorted tie-breaking
inherited from the task graph, and adapters that are pure functions of their
input. A task whose dependency did not succeed is SKIPPED, never guessed at.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.contracts.validation import ContractValidator
from core.graph.task_graph import analyze_tasks
from core.validation.semantic import SemanticIssue
from executor.adapters import AdapterRegistry


@dataclass(frozen=True, slots=True)
class SimulationResult:
    """Explicit simulator outcome: the trace plus any pre-flight findings."""

    ok: bool
    trace: dict[str, Any] | None
    issues: tuple[SemanticIssue, ...]


class ExecutionSimulator:
    """Simulate a Plan's execution flow deterministically with no side effects."""

    def __init__(
        self,
        adapters: AdapterRegistry,
        *,
        validator: ContractValidator | None = None,
    ) -> None:
        self._adapters = adapters
        self._validator = validator or ContractValidator()

    def simulate(self, plan: Mapping[str, Any]) -> SimulationResult:
        """Produce a contract-valid execution trace, or explicit pre-flight issues."""
        tasks = [t for t in plan.get("tasks", []) if isinstance(t, Mapping)]
        actions_by_id: dict[str, Mapping[str, Any]] = {
            str(a["id"]): a
            for a in plan.get("actions", [])
            if isinstance(a, Mapping) and isinstance(a.get("id"), str)
        }
        analysis = analyze_tasks(tasks)
        if not analysis.is_dag or any(i.code == "missing_dependency" for i in analysis.issues):
            issues = tuple(
                SemanticIssue(item.code, f"tasks{item.location}", item.message)
                for item in analysis.issues
            )
            return SimulationResult(ok=False, trace=None, issues=issues)

        tasks_by_id = {str(t["id"]): t for t in tasks if isinstance(t.get("id"), str)}
        events: list[dict[str, Any]] = []
        seq = 0

        def emit(event_type: str, **fields: Any) -> None:
            nonlocal seq
            event: dict[str, Any] = {"seq": seq, "event_type": event_type}
            event.update({k: v for k, v in fields.items() if v is not None})
            events.append(event)
            seq += 1

        emit("plan_started")
        succeeded: set[str] = set()
        any_failure = False

        for task_id in analysis.order:
            task = tasks_by_id[task_id]
            deps = [d for d in task.get("depends_on", []) if isinstance(d, str)]
            if any(dep not in succeeded for dep in deps):
                emit(
                    "task_skipped",
                    task_id=task_id,
                    detail={"reason": "dependency did not succeed"},
                )
                continue

            emit("task_started", task_id=task_id)
            task_failed = False
            for action_id in task.get("action_ids", []):
                action = actions_by_id.get(str(action_id))
                if action is None:
                    emit(
                        "action_failed",
                        task_id=task_id,
                        action_id=str(action_id),
                        detail={
                            "code": "MISSING_ACTION",
                            "message": f"action {action_id!r} not found in plan",
                        },
                    )
                    task_failed = True
                    break

                capability_id = str(action.get("capability_id", ""))
                action_type = str(action.get("action_type", ""))
                emit(
                    "action_started",
                    task_id=task_id,
                    action_id=str(action_id),
                    capability_id=capability_id,
                    action_type=action_type,
                )
                adapter = self._adapters.get(capability_id)
                if adapter is None:
                    emit(
                        "action_failed",
                        task_id=task_id,
                        action_id=str(action_id),
                        capability_id=capability_id,
                        action_type=action_type,
                        detail={
                            "code": "NO_ADAPTER",
                            "message": f"no adapter registered for capability {capability_id!r}",
                        },
                    )
                    task_failed = True
                    break

                outcome = adapter.execute(action)
                if outcome.ok:
                    emit(
                        "action_succeeded",
                        task_id=task_id,
                        action_id=str(action_id),
                        capability_id=capability_id,
                        action_type=action_type,
                        detail=dict(outcome.output),
                    )
                else:
                    emit(
                        "action_failed",
                        task_id=task_id,
                        action_id=str(action_id),
                        capability_id=capability_id,
                        action_type=action_type,
                        detail=dict(outcome.error or {"code": "UNKNOWN"}),
                    )
                    task_failed = True
                    break

            if task_failed:
                any_failure = True
                emit(
                    "task_failed",
                    task_id=task_id,
                    detail={"reason": "an action failed; see preceding action_failed event"},
                )
            else:
                succeeded.add(task_id)
                emit("task_succeeded", task_id=task_id)

        skipped = len(analysis.order) - len(succeeded)
        if any_failure or skipped:
            emit(
                "plan_failed",
                detail={"succeeded": len(succeeded), "not_succeeded": skipped},
            )
            final_state = "FAILED"
        else:
            emit("plan_succeeded")
            final_state = "SUCCEEDED"

        trace: dict[str, Any] = {
            "schema_version": "0.1.0",
            "id": f"trace-{plan.get('id', 'unknown')}",
            "run_id": str(plan.get("run_id", "")),
            "correlation_id": str(plan.get("correlation_id", "")),
            "created_at": str(plan.get("created_at", "")),
            "plan_id": str(plan.get("id", "")),
            "simulated": True,
            "events": events,
            "final_state": final_state,
        }
        self._validator.validate("execution-trace", trace)
        return SimulationResult(ok=final_state == "SUCCEEDED", trace=trace, issues=())
