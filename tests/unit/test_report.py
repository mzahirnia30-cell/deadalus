from pathlib import Path

from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.validation.report import ValidationReportBuilder
from executor.adapters import AdapterRegistry, SimulatedAdapter
from executor.simulator import ExecutionSimulator


def _trace(contract_fixtures: Path, *, fail: bool = False) -> dict:
    plan = load_json(contract_fixtures / "plan.valid.json")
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


def test_report_is_contract_valid_and_passes(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    report = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    ContractValidator().validate("validation-report", report)
    assert report["valid"] is True
    assert all(check["passed"] for check in report["checks"])
    assert {check["criterion_id"] for check in report["checks"]} == {
        "cube-exists",
        "all-tasks-succeeded",
    }


def test_simulated_confidence_is_capped(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    report = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    assert 0 < report["confidence"] <= 0.7


def test_failed_execution_fails_criteria_with_reasons(contract_fixtures: Path) -> None:
    goal = load_json(contract_fixtures / "goal.valid.json")
    report = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures, fail=True))
    assert report["valid"] is False
    assert all(not check["passed"] for check in report["checks"])
    assert all(check["reason"] for check in report["checks"])


def test_unknown_criterion_kind_fails_explicitly(contract_fixtures: Path) -> None:
    goal = dict(load_json(contract_fixtures / "goal.valid.json"))
    goal["success_criteria"] = [
        {"criterion_id": "mystery", "kind": "quantum_check", "expected": 42}
    ]
    report = ValidationReportBuilder().build(goal=goal, trace=_trace(contract_fixtures))
    assert report["valid"] is False
    assert "unknown criterion kind" in report["checks"][0]["reason"]
