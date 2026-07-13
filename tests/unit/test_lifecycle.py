from pathlib import Path
from typing import Any

from core.contracts.serialization import load_json
from core.validation.lifecycle import TraceLifecycleValidator, validate_plan_lifecycle


def _trace(events: list[dict[str, Any]], final_state: str = "SUCCEEDED") -> dict[str, Any]:
    return {
        "schema_version": "0.1.0",
        "id": "trace-x",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-11T12:00:00Z",
        "plan_id": "plan-x",
        "simulated": True,
        "events": events,
        "final_state": final_state,
    }


def _ok_events() -> list[dict[str, Any]]:
    return [
        {"seq": 0, "event_type": "plan_started"},
        {"seq": 1, "event_type": "task_started", "task_id": "t1"},
        {"seq": 2, "event_type": "task_succeeded", "task_id": "t1"},
        {"seq": 3, "event_type": "plan_succeeded"},
    ]


def test_consistent_trace_passes() -> None:
    result = TraceLifecycleValidator().validate(_trace(_ok_events()))
    assert result.ok
    assert result.issues == ()


def test_non_monotonic_sequence_detected() -> None:
    events = _ok_events()
    events[2]["seq"] = 1
    issues = TraceLifecycleValidator().validate_trace(_trace(events))
    assert any(issue.code == "non_monotonic_seq" for issue in issues)


def test_task_event_after_terminal_state_detected() -> None:
    events = [
        {"seq": 0, "event_type": "plan_started"},
        {"seq": 1, "event_type": "task_started", "task_id": "t1"},
        {"seq": 2, "event_type": "task_succeeded", "task_id": "t1"},
        {"seq": 3, "event_type": "task_started", "task_id": "t1"},
        {"seq": 4, "event_type": "plan_succeeded"},
    ]
    issues = TraceLifecycleValidator().validate_trace(_trace(events))
    assert any(issue.code == "lifecycle_order" for issue in issues)


def test_failure_without_error_detail_detected() -> None:
    events = [
        {"seq": 0, "event_type": "plan_started"},
        {"seq": 1, "event_type": "task_started", "task_id": "t1"},
        {"seq": 2, "event_type": "task_failed", "task_id": "t1"},
        {"seq": 3, "event_type": "plan_failed", "detail": {"reason": "task failed"}},
    ]
    issues = TraceLifecycleValidator().validate_trace(_trace(events, final_state="FAILED"))
    assert any(issue.code == "missing_error_detail" for issue in issues)


def test_final_state_mismatch_detected() -> None:
    issues = TraceLifecycleValidator().validate_trace(_trace(_ok_events(), final_state="FAILED"))
    assert any(issue.code == "final_state_mismatch" for issue in issues)


def test_dependency_order_violation_detected() -> None:
    plan = {
        "tasks": [
            {"id": "t1", "depends_on": []},
            {"id": "t2", "depends_on": ["t1"]},
        ]
    }
    events = [
        {"seq": 0, "event_type": "plan_started"},
        {"seq": 1, "event_type": "task_started", "task_id": "t2"},
        {"seq": 2, "event_type": "task_succeeded", "task_id": "t2"},
        {"seq": 3, "event_type": "task_started", "task_id": "t1"},
        {"seq": 4, "event_type": "task_succeeded", "task_id": "t1"},
        {"seq": 5, "event_type": "plan_succeeded"},
    ]
    issues = TraceLifecycleValidator().validate_trace(_trace(events), plan=plan)
    assert any(issue.code == "dependency_violation" for issue in issues)


def test_plan_lifecycle_valid_fixture_passes(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    assert validate_plan_lifecycle(plan) == ()


def test_plan_with_non_pending_task_rejected(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    plan["tasks"][0]["state"] = "RUNNING"
    issues = validate_plan_lifecycle(plan)
    assert any(issue.code == "invalid_initial_state" for issue in issues)


def test_task_created_before_plan_rejected(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    plan["tasks"][0]["created_at"] = "2026-07-10T12:00:00Z"
    issues = validate_plan_lifecycle(plan)
    assert any(issue.code == "temporal_inconsistency" for issue in issues)
