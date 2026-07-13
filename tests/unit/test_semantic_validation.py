from pathlib import Path

from core.contracts.serialization import load_json
from core.validation.semantic import PlanSemanticValidator


def test_valid_plan_has_no_issues(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    goal = load_json(contract_fixtures / "goal.valid.json")
    result = PlanSemanticValidator().validate(plan, goal=goal)
    assert result.ok
    assert result.issues == ()


def test_cycle_plan_is_rejected(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.cycle.json")
    result = PlanSemanticValidator().validate(plan)
    assert not result.ok
    assert any(issue.code == "cycle" for issue in result.issues)


def test_missing_dependency_is_detected(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.missing-dep.json")
    issues = PlanSemanticValidator().validate_plan(plan)
    assert any(issue.code == "missing_dependency" for issue in issues)


def test_dangling_action_reference_is_detected(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.dangling-action.json")
    issues = PlanSemanticValidator().validate_plan(plan)
    assert any(issue.code == "dangling_action_task" for issue in issues)


def test_issue_order_is_deterministic(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.cycle.json")
    validator = PlanSemanticValidator()
    assert validator.validate_plan(plan) == validator.validate_plan(plan)
