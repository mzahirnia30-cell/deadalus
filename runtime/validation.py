"""Runtime validation — observed-state checks including object_exists (EQ-18)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from core.contracts.validation import ContractValidator
from core.validation.report import ObservedValidation, ValidationReportBuilder
from runtime.observation import SceneState

_SIMULATED_CAP = 0.7


@dataclass(frozen=True, slots=True)
class RuntimeValidationResult:
    """Validation outcome with scene-aware criterion support."""

    report: dict[str, Any]
    observations: tuple[dict[str, Any], ...]
    valid: bool
    confidence: float


class RuntimeValidator:
    """Validate goals against traces and optional scene observations."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._trace_builder = ValidationReportBuilder(validator=self._validator)

    def validate(
        self,
        *,
        goal: Mapping[str, Any],
        trace: Mapping[str, Any],
        scene: SceneState | None = None,
        scene_observations: Sequence[Mapping[str, Any]] = (),
    ) -> RuntimeValidationResult:
        """Evaluate criteria; ``object_exists`` uses scene state when present."""
        criteria = [item for item in goal.get("success_criteria", []) if isinstance(item, Mapping)]
        if scene is None and not any(c.get("kind") == "object_exists" for c in criteria):
            base = self._trace_builder.build(goal=goal, trace=trace)
            return RuntimeValidationResult(
                report=base.report,
                observations=base.observations,
                valid=base.valid,
                confidence=base.confidence,
            )

        events = [e for e in trace.get("events", []) if isinstance(e, Mapping)]
        checks = [self._check(criterion, trace, events, scene) for criterion in criteria]
        statuses = {check["status"] for check in checks}
        if statuses == {"PASSED"}:
            status = "PASSED"
        elif "FAILED" in statuses:
            status = "FAILED"
        else:
            status = "INDETERMINATE"

        observations = list(scene_observations) if scene_observations else []
        if not observations and scene is not None:
            observations = [
                {
                    "schema_version": "0.1.0",
                    "id": f"obs-val-{trace.get('id', 'unknown')}",
                    "run_id": str(trace.get("run_id", "")),
                    "correlation_id": str(trace.get("correlation_id", "")),
                    "created_at": str(trace.get("created_at", "")),
                    "action_id": "runtime-validate",
                    "subject": "scene",
                    "observer": {
                        "adapter_id": "runtime.validator",
                        "adapter_version": "0.1.0",
                        "tool_version": "scene-state",
                    },
                    "payload_schema": (
                        "https://daedalus.local/schemas/0.1.0/scene-observation.json"
                    ),
                    "payload": scene.snapshot(),
                }
            ]

        if not observations:
            # Fall back to trace-derived observations so ADR-0004 still holds.
            base = self._trace_builder.build(goal=goal, trace=trace)
            return RuntimeValidationResult(
                report=base.report,
                observations=base.observations,
                valid=base.valid,
                confidence=base.confidence,
            )

        for observation in observations:
            self._validator.validate("observation", dict(observation))

        report: dict[str, Any] = {
            "schema_version": "0.1.0",
            "id": f"vr-{trace.get('id', 'unknown')}",
            "run_id": str(trace.get("run_id", "")),
            "correlation_id": str(trace.get("correlation_id", "")),
            "created_at": str(trace.get("created_at", "")),
            "status": status,
            "checks": checks,
            "observation_ids": [str(obs["id"]) for obs in observations],
        }
        self._validator.validate("validation-report", report)

        ratio = (
            sum(1 for check in checks if check["status"] == "PASSED") / len(checks)
            if checks
            else 0.0
        )
        simulated = bool(trace.get("simulated"))
        confidence = round(min(ratio, _SIMULATED_CAP) if simulated else ratio, 4)
        return RuntimeValidationResult(
            report=report,
            observations=tuple(dict(obs) for obs in observations),
            valid=status == "PASSED",
            confidence=confidence,
        )

    @staticmethod
    def _check(
        criterion: Mapping[str, Any],
        trace: Mapping[str, Any],
        events: list[Mapping[str, Any]],
        scene: SceneState | None,
    ) -> dict[str, Any]:
        criterion_id = str(criterion.get("criterion_id", ""))
        kind = str(criterion.get("kind", ""))
        expected = criterion.get("expected")

        if kind == "object_exists":
            name = str(expected)
            if scene is None:
                return {
                    "criterion_id": criterion_id,
                    "status": "INDETERMINATE",
                    "message": "object_exists requires scene observation; none available",
                    "expected": expected,
                    "actual": None,
                }
            passed = scene.has_object(name)
            return {
                "criterion_id": criterion_id,
                "status": "PASSED" if passed else "FAILED",
                "message": (
                    f"object {name!r} present in scene"
                    if passed
                    else f"object {name!r} missing; observed={list(scene.object_names())}"
                ),
                "expected": expected,
                "actual": list(scene.object_names()),
            }

        if kind == "trace_contains_action":
            actual = sorted(
                {
                    str(event.get("action_type"))
                    for event in events
                    if event.get("event_type") == "action_succeeded"
                    and isinstance(event.get("action_type"), str)
                }
            )
            passed = expected in actual
            return {
                "criterion_id": criterion_id,
                "status": "PASSED" if passed else "FAILED",
                "message": (
                    f"succeeded action types observed: {actual}"
                    if passed
                    else f"no succeeded action of type {expected!r}; observed: {actual}"
                ),
                "expected": expected,
                "actual": actual,
            }

        if kind == "all_tasks_succeeded":
            failed = [e for e in events if e.get("event_type") in ("task_failed", "task_skipped")]
            final_state = trace.get("final_state")
            passed = not failed and final_state == "SUCCEEDED"
            return {
                "criterion_id": criterion_id,
                "status": "PASSED" if passed else "FAILED",
                "message": (
                    "all tasks succeeded and final_state is 'SUCCEEDED'"
                    if passed
                    else f"{len(failed)} task(s) failed or skipped; final_state={final_state!r}"
                ),
                "expected": expected,
                "actual": final_state,
            }

        return {
            "criterion_id": criterion_id,
            "status": "INDETERMINATE",
            "message": (
                f"unknown criterion kind {kind!r}; supported: "
                "object_exists, trace_contains_action, all_tasks_succeeded"
            ),
            "expected": expected,
            "actual": None,
        }


# Re-export for callers that need the Phase 2 type.
__all__ = ["ObservedValidation", "RuntimeValidationResult", "RuntimeValidator"]
