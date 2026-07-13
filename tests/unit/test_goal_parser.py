from pathlib import Path

import pytest

from core.contracts.serialization import load_json
from planner.goal_parser import (
    GoalParseError,
    NaturalLanguageNotSupported,
    StructuredGoalParser,
)


def test_parses_structured_goal(contract_fixtures: Path) -> None:
    payload = load_json(contract_fixtures / "goal.valid.json")
    goal = StructuredGoalParser().parse(payload)
    assert goal.objective == "Create a Cube"
    assert goal.constraints == ("Use the approved Blender adapter",)
    assert goal.success_criteria[0].criterion_id == "cube-exists"


def test_natural_language_is_rejected() -> None:
    with pytest.raises(NaturalLanguageNotSupported):
        StructuredGoalParser().parse("please make me a cube")


def test_unknown_field_is_rejected(contract_fixtures: Path) -> None:
    payload = load_json(contract_fixtures / "goal.unknown-field.json")
    with pytest.raises(GoalParseError):
        StructuredGoalParser().parse(payload)


def test_unsupported_version_is_rejected(contract_fixtures: Path) -> None:
    payload = dict(load_json(contract_fixtures / "goal.valid.json"))
    payload["schema_version"] = "0.2.0"
    with pytest.raises(GoalParseError):
        StructuredGoalParser().parse(payload)


def test_non_object_is_rejected() -> None:
    with pytest.raises(GoalParseError):
        StructuredGoalParser().parse(12345)
