from pathlib import Path

from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.validation.semantic import PlanSemanticValidator
from core.versioning.compatibility import ContractCompatibilityChecker
from planner.goal_parser import StructuredGoalParser

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"


def test_end_to_end_structured_goal_to_validated_plan() -> None:
    goal_payload = load_json(FIXTURES / "goal.valid.json")
    plan = load_json(FIXTURES / "plan.valid.json")

    # 1) Deterministic structured-goal intake (no natural language).
    goal = StructuredGoalParser().parse(goal_payload)

    # 2) Semantic validation of the plan against the goal.
    validator = PlanSemanticValidator(
        validator=ContractValidator(),
        compatibility=ContractCompatibilityChecker(),
    )
    result = validator.validate(plan, goal=goal_payload)

    assert result.ok
    assert result.issues == ()
    assert goal.run_id == plan["run_id"]


def test_end_to_end_detects_broken_plan() -> None:
    plan = load_json(FIXTURES / "plan.cycle.json")
    result = PlanSemanticValidator().validate(plan)
    assert not result.ok
    assert any(issue.code == "cycle" for issue in result.issues)
