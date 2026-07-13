from pathlib import Path
from typing import Any

import pytest

from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.validation.report import ValidationReportBuilder
from executor.adapters import AdapterRegistry, SimulatedAdapter
from executor.simulator import ExecutionSimulator


def _trace(contract_fixtures: Path, *, fail: bool = False) -> dict[str, Any]:
    plan = load_json(contract_fixtures / "plan.valid.json")
    assert isinstance(plan, dict)
    adapters = AdapterRegistry(
        [
            SimulatedAdapter(
                "blender.scene",
                {"create_cube"},
                failing_action_types={"create_cube"} if fail else (),
            )
        ]
    )
    result = ExecutionSimulator(adapters).simulate(plan)
    assert result.trace is not None
    return result.trace


def test_report_and_observations_are_contract_valid(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(goal, dict)
    outcome = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    validator = ContractValidator()
    validator.validate("validation-report", outcome.report)
    for observation in outcome.observations:
        validator.validate("observation", observation)
    assert outcome.valid
    assert outcome.report["status"] == "PASSED"
    assert {check["criterion_id"] for check in outcome.report["checks"]} == {
        "cube-exists",
        "all-tasks-succeeded",
    }
    assert outcome.report["observation_ids"] == [obs["id"] for obs in outcome.observations]


def test_simulated_confidence_is_capped(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(goal, dict)
    outcome = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    assert 0 < outcome.confidence <= 0.7


def test_failed_execution_fails_criteria_with_reasons(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(goal, dict)
    outcome = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures, fail=True))
    assert not outcome.valid
    assert outcome.report["status"] == "FAILED"
    assert all(check["status"] == "FAILED" for check in outcome.report["checks"])
    assert all(check["message"] for check in outcome.report["checks"])


def test_unknown_criterion_kind_is_indeterminate_not_guessed(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(goal, dict)
    goal["success_criteria"] = [
        {"criterion_id": "mystery", "kind": "quantum_check", "expected": 42}
    ]
    outcome = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    assert not outcome.valid
    assert outcome.report["status"] == "INDETERMINATE"
    assert "unknown criterion kind" in outcome.report["checks"][0]["message"]


def test_trace_without_observations_is_rejected(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(goal, dict)
    empty_trace = {
        "id": "trace-x",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-11T12:00:00Z",
        "plan_id": "plan-x",
        "simulated": True,
        "events": [],
        "final_state": "FAILED",
    }
    with pytest.raises(ValueError, match="observation"):
        ValidationReportBuilder().build(goal=goal, trace=empty_trace)
