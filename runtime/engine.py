"""Runtime Engine — execute validated plans via the adapter seam (ADR-0016).

Deterministic walk of a Plan in topological order. Unlike the Phase 2 simulator,
this engine is the production execution path: adapters may perform real side
effects when registered. Traces are contract-valid ``execution-trace`` envelopes.

Preflight enforces the existing plan/graph/schema semantic gate before any
adapter side effect. Unexpected adapter exceptions and interrupts are converted
into durable FAILED traces so the same engine instance can recover in-process.
Non-finite adapter payloads are rejected (Deterministic JSON Profile).
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.contracts.validation import ContractValidator
from core.graph.task_graph import analyze_tasks
from core.validation.semantic import PlanSemanticValidator, SemanticIssue
from executor.adapters import ActionOutcome, AdapterRegistry, ExecutionAdapter
from runtime.observation import ObservationLayer, SceneState
from runtime.protocols import ObservingAdapter


@dataclass(frozen=True, slots=True)
class RuntimeResult:
    """Explicit runtime outcome: trace, observations, and pre-flight issues."""

    ok: bool
    trace: dict[str, Any] | None
    observations: tuple[dict[str, Any], ...]
    scene: SceneState | None
    issues: tuple[SemanticIssue, ...]


def _contains_non_finite(value: Any) -> bool:
    """Return True when ``value`` recursively contains a non-finite float."""
    if isinstance(value, float) and not math.isfinite(value):
        return True
    if isinstance(value, Mapping):
        return any(_contains_non_finite(child) for child in value.values())
    if isinstance(value, (list, tuple)):
        return any(_contains_non_finite(child) for child in value)
    return False


class RuntimeEngine:
    """Execute a Plan through registered adapters and collect observations."""

    def __init__(
        self,
        adapters: AdapterRegistry,
        *,
        validator: ContractValidator | None = None,
        observation_layer: ObservationLayer | None = None,
        semantic_validator: PlanSemanticValidator | None = None,
    ) -> None:
        self._adapters = adapters
        self._validator = validator or ContractValidator()
        self._observations = observation_layer or ObservationLayer(validator=self._validator)
        self._semantic = semantic_validator or PlanSemanticValidator(validator=self._validator)

    def execute(self, plan: Mapping[str, Any]) -> RuntimeResult:
        """Run the plan; return a contract-valid trace and scene observations."""
        preflight = self._semantic.validate(plan)
        if not preflight.ok:
            return RuntimeResult(
                ok=False,
                trace=None,
                observations=(),
                scene=None,
                issues=preflight.issues,
            )

        tasks = [t for t in plan.get("tasks", []) if isinstance(t, Mapping)]
        actions_by_id: dict[str, Mapping[str, Any]] = {
            str(a["id"]): a
            for a in plan.get("actions", [])
            if isinstance(a, Mapping) and isinstance(a.get("id"), str)
        }
        analysis = analyze_tasks(tasks)
        # Semantic preflight already refused graph/schema issues; order is safe.
        if not analysis.ok or not analysis.order:
            issues = tuple(
                SemanticIssue(item.code, f"tasks{item.location}", item.message)
                for item in analysis.issues
            )
            return RuntimeResult(ok=False, trace=None, observations=(), scene=None, issues=issues)

        tasks_by_id = {str(t["id"]): t for t in tasks if isinstance(t.get("id"), str)}
        events: list[dict[str, Any]] = []
        seq = 0
        simulated = True
        scene = SceneState()
        observations: list[dict[str, Any]] = []

        def emit(event_type: str, **fields: Any) -> None:
            nonlocal seq
            event: dict[str, Any] = {"seq": seq, "event_type": event_type}
            event.update({k: v for k, v in fields.items() if v is not None})
            events.append(event)
            seq += 1

        def finish(final_state: str) -> RuntimeResult:
            trace: dict[str, Any] = {
                "schema_version": "0.1.0",
                "id": f"trace-{plan.get('id', 'unknown')}",
                "run_id": str(plan.get("run_id", "")),
                "correlation_id": str(plan.get("correlation_id", "")),
                "created_at": str(plan.get("created_at", "")),
                "plan_id": str(plan.get("id", "")),
                "simulated": simulated,
                "events": events,
                "final_state": final_state,
            }
            self._validator.validate("execution-trace", trace)
            return RuntimeResult(
                ok=final_state == "SUCCEEDED",
                trace=trace,
                observations=tuple(observations),
                scene=scene if observations else None,
                issues=(),
            )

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

                if not _is_simulated_adapter(adapter):
                    simulated = False

                outcome = self._invoke_adapter(adapter, action)
                if outcome.ok and _contains_non_finite(outcome.output):
                    outcome = ActionOutcome(
                        ok=False,
                        error={
                            "code": "NON_FINITE_OUTPUT",
                            "message": (
                                "adapter output contains non-finite number "
                                "(NaN/Inf); rejected by Deterministic JSON Profile"
                            ),
                        },
                    )

                if outcome.ok:
                    detail = dict(outcome.output)
                    emit(
                        "action_succeeded",
                        task_id=task_id,
                        action_id=str(action_id),
                        capability_id=capability_id,
                        action_type=action_type,
                        detail=detail,
                    )
                    if isinstance(adapter, ObservingAdapter):
                        scene = adapter.observe_scene()
                        observations.append(
                            self._observations.from_scene(
                                scene=scene,
                                action_id=str(action_id),
                                plan=plan,
                                adapter_id=capability_id,
                            )
                        )
                else:
                    error_detail = dict(outcome.error or {"code": "UNKNOWN"})
                    if _contains_non_finite(error_detail):
                        error_detail = {
                            "code": "ADAPTER_ERROR_NON_FINITE",
                            "message": (
                                "adapter error payload contained non-finite number; "
                                "original detail suppressed"
                            ),
                        }
                    emit(
                        "action_failed",
                        task_id=task_id,
                        action_id=str(action_id),
                        capability_id=capability_id,
                        action_type=action_type,
                        detail=error_detail,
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
            return finish("FAILED")
        emit("plan_succeeded")
        return finish("SUCCEEDED")

    @staticmethod
    def _invoke_adapter(adapter: ExecutionAdapter, action: Mapping[str, Any]) -> ActionOutcome:
        """Execute an adapter; never let Exception or KeyboardInterrupt escape."""
        try:
            return adapter.execute(action)
        except KeyboardInterrupt:
            # Durable FAILED path (final_state enum is SUCCEEDED|FAILED only).
            # Returning an outcome keeps the engine recoverable in-process.
            return ActionOutcome(
                ok=False,
                error={
                    "code": "ADAPTER_INTERRUPTED",
                    "message": "adapter raised KeyboardInterrupt; execution aborted safely",
                },
            )
        except Exception as exc:
            return ActionOutcome(
                ok=False,
                error={
                    "code": "ADAPTER_EXCEPTION",
                    "message": f"{type(exc).__name__}: {exc}",
                },
            )


def _is_simulated_adapter(adapter: ExecutionAdapter) -> bool:
    marker = getattr(adapter, "is_simulated", None)
    if isinstance(marker, bool):
        return marker
    return type(adapter).__name__ == "SimulatedAdapter"
