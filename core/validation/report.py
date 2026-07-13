"""Observed-state validation-report builder (ADR-0004).

Builds a contract-valid ``validation-report`` envelope from a Goal's success
criteria and an execution trace (the observation). Every check answers: which
criterion, did it pass, and why. Unknown criterion kinds fail explicitly —
semantics are never invented for them.

Confidence is a deterministic, documented estimate, not a measurement: the
passed-check ratio, capped at ``0.7`` when the evidence is a *simulated* trace
(simulation proves flow consistency, not real-world effect).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from core.contracts.validation import ContractValidator

_SIMULATED_CONFIDENCE_CAP = 0.7

_KNOWN_KINDS = ("all_tasks_succeeded", "trace_contains_action")


class ValidationReportBuilder:
    """Evaluate goal success criteria against an execution trace."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()

    def build(self, *, goal: Mapping[str, Any], trace: Mapping[str, Any]) -> dict[str, Any]:
        """Return a contract-valid validation-report envelope (validated before return)."""
        events = _events(trace)
        checks = [self._check(criterion, trace, events) for criterion in _criteria(goal)]
        valid = bool(checks) and all(check["passed"] for check in checks)
        confidence = self._confidence(checks, simulated=bool(trace.get("simulated")))

        report: dict[str, Any] = {
            "schema_version": "0.1.0",
            "id": f"vr-{trace.get('id', 'unknown')}",
            "run_id": str(trace.get("run_id", "")),
            "correlation_id": str(trace.get("correlation_id", "")),
            "created_at": str(trace.get("created_at", "")),
            "subject_id": str(trace.get("plan_id", "")),
            "observations": [
                {
                    "source": f"execution-trace:{trace.get('id', 'unknown')}",
                    "observed": {
                        "final_state": trace.get("final_state"),
                        "event_count": len(events),
                        "simulated": bool(trace.get("simulated")),
                    },
                }
            ],
            "checks": checks,
            "valid": valid,
            "confidence": confidence,
        }
        self._validator.validate("validation-report", report)
        return report

    def _check(
        self,
        criterion: Mapping[str, Any],
        trace: Mapping[str, Any],
        events: list[Mapping[str, Any]],
    ) -> dict[str, Any]:
        criterion_id = str(criterion.get("criterion_id", ""))
        kind = str(criterion.get("kind", ""))
        expected = criterion.get("expected")

        if kind == "trace_contains_action":
            hits = [
                event
                for event in events
                if event.get("event_type") == "action_succeeded"
                and event.get("action_type") == expected
            ]
            passed = bool(hits)
            reason = (
                f"trace contains {len(hits)} succeeded action(s) of type {expected!r}"
                if passed
                else f"no succeeded action of type {expected!r} found in trace"
            )
        elif kind == "all_tasks_succeeded":
            failed = [e for e in events if e.get("event_type") in ("task_failed", "task_skipped")]
            passed = not failed and trace.get("final_state") == "SUCCEEDED"
            reason = (
                "all tasks succeeded and final_state is 'SUCCEEDED'"
                if passed
                else f"{len(failed)} task(s) failed or skipped, "
                f"final_state={trace.get('final_state')!r}"
            )
        else:
            passed = False
            reason = (
                f"unknown criterion kind {kind!r}; supported kinds: {list(_KNOWN_KINDS)}. "
                "Semantics for new kinds require an ADR, not a guess"
            )
        return {"criterion_id": criterion_id, "passed": passed, "reason": reason}

    @staticmethod
    def _confidence(checks: Sequence[Mapping[str, Any]], *, simulated: bool) -> float:
        if not checks:
            return 0.0
        ratio = sum(1 for check in checks if check["passed"]) / len(checks)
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
