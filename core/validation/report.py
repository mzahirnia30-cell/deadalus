"""Observed-state validation-report builder (ADR-0004).

Evaluates a Goal's success criteria against an execution trace, materializing
the observed evidence as contract-valid ``observation`` envelopes and the
verdict as the frozen Phase 1 ``validation-report`` envelope
(PASSED / FAILED / INDETERMINATE per check). Unknown criterion kinds are
reported ``INDETERMINATE`` — semantics are never invented for them.

Confidence is a deterministic, documented **estimate, not a measurement**: the
passed-check ratio, capped at ``0.7`` when the evidence is a *simulated* trace
(simulation proves flow consistency, not real-world effect). It is returned on
the result value, not stored in the frozen envelope.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from core.contracts.validation import ContractValidator

_SIMULATED_CONFIDENCE_CAP = 0.7

_KNOWN_KINDS = ("all_tasks_succeeded", "trace_contains_action")

_OBSERVED_EVENTS = frozenset({"action_succeeded", "action_failed"})


@dataclass(frozen=True, slots=True)
class ObservedValidation:
    """Explicit result: the report envelope, its evidence, and a confidence estimate."""

    report: dict[str, Any]
    observations: tuple[dict[str, Any], ...]
    valid: bool
    confidence: float


class ValidationReportBuilder:
    """Evaluate goal success criteria against an execution trace."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()

    def build(self, *, goal: Mapping[str, Any], trace: Mapping[str, Any]) -> ObservedValidation:
        """Return contract-valid observations + report, or raise for unusable input."""
        events = _events(trace)
        observations = self._observations(trace, events)
        if not observations:
            raise ValueError(
                "cannot build an observed-state validation report: the trace contains "
                "no executed actions to observe (ADR-0004 requires >= 1 observation)"
            )

        checks = [self._check(criterion, trace, events) for criterion in _criteria(goal)]
        statuses = {check["status"] for check in checks}
        if statuses == {"PASSED"}:
            status = "PASSED"
        elif "FAILED" in statuses:
            status = "FAILED"
        else:
            status = "INDETERMINATE"

        report: dict[str, Any] = {
            "schema_version": "0.1.0",
            "id": f"vr-{trace.get('id', 'unknown')}",
            "run_id": str(trace.get("run_id", "")),
            "correlation_id": str(trace.get("correlation_id", "")),
            "created_at": str(trace.get("created_at", "")),
            "status": status,
            "checks": checks,
            "observation_ids": [obs["id"] for obs in observations],
        }
        for observation in observations:
            self._validator.validate("observation", observation)
        self._validator.validate("validation-report", report)

        confidence = self._confidence(checks, simulated=bool(trace.get("simulated")))
        return ObservedValidation(
            report=report,
            observations=tuple(observations),
            valid=status == "PASSED",
            confidence=confidence,
        )

    def _observations(
        self, trace: Mapping[str, Any], events: list[Mapping[str, Any]]
    ) -> list[dict[str, Any]]:
        observations: list[dict[str, Any]] = []
        trace_id = str(trace.get("id", "unknown"))
        for event in events:
            if event.get("event_type") not in _OBSERVED_EVENTS:
                continue
            action_id = event.get("action_id")
            if not isinstance(action_id, str):
                continue
            observations.append(
                {
                    "schema_version": "0.1.0",
                    "id": f"obs-{trace_id}-{event.get('seq')}",
                    "run_id": str(trace.get("run_id", "")),
                    "correlation_id": str(trace.get("correlation_id", "")),
                    "created_at": str(trace.get("created_at", "")),
                    "action_id": action_id,
                    "subject": f"task:{event.get('task_id', 'unknown')}",
                    "observer": {
                        "adapter_id": "executor.simulator",
                        "adapter_version": "0.1.0",
                        "tool_version": "simulated (no external tool)",
                    },
                    "payload_schema": (
                        "https://daedalus.local/schemas/0.1.0/simulated-action-observation.json"
                    ),
                    "payload": {
                        "event_type": event.get("event_type"),
                        "detail": dict(event.get("detail", {})),
                    },
                }
            )
        return observations

    def _check(
        self,
        criterion: Mapping[str, Any],
        trace: Mapping[str, Any],
        events: list[Mapping[str, Any]],
    ) -> dict[str, Any]:
        criterion_id = str(criterion.get("criterion_id", ""))
        kind = str(criterion.get("kind", ""))
        expected = criterion.get("expected")
        actual: Any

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
            status = "PASSED" if passed else "FAILED"
            message = (
                f"succeeded action types observed: {actual}"
                if passed
                else f"no succeeded action of type {expected!r}; observed: {actual}"
            )
        elif kind == "all_tasks_succeeded":
            failed = [e for e in events if e.get("event_type") in ("task_failed", "task_skipped")]
            actual = trace.get("final_state")
            passed = not failed and actual == "SUCCEEDED"
            status = "PASSED" if passed else "FAILED"
            message = (
                "all tasks succeeded and final_state is 'SUCCEEDED'"
                if passed
                else f"{len(failed)} task(s) failed or skipped; final_state={actual!r}"
            )
        else:
            status = "INDETERMINATE"
            actual = None
            message = (
                f"unknown criterion kind {kind!r}; supported kinds: {list(_KNOWN_KINDS)}. "
                "Semantics for new kinds require an ADR, not a guess"
            )
        return {
            "criterion_id": criterion_id,
            "status": status,
            "message": message,
            "expected": expected,
            "actual": actual,
        }

    @staticmethod
    def _confidence(checks: Sequence[Mapping[str, Any]], *, simulated: bool) -> float:
        if not checks:
            return 0.0
        ratio = sum(1 for check in checks if check["status"] == "PASSED") / len(checks)
        return round(min(ratio, _SIMULATED_CONFIDENCE_CAP) if simulated else ratio, 4)


def _criteria(goal: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    raw = goal.get("success_criteria", [])
    if isinstance(raw, (str, bytes)) or not isinstance(raw, Sequence):
        return []
    return [item for item in raw if isinstance(item, Mapping)]


def _events(trace: Mapping[str, Any]) -> list[Mapping[str, Any]]:
    raw = trace.get("events", [])
    if isinstance(raw, (str, bytes)) or not isinstance(raw, Sequence):
        return []
    return [item for item in raw if isinstance(item, Mapping)]
