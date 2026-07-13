from pathlib import Path

import pytest

from core.contracts.errors import ContractValidationError
from core.contracts.serialization import canonical_dumps, load_json
from core.contracts.validation import CONTRACT_NAMES, ContractValidator


def test_all_seven_contracts_load() -> None:
    validator = ContractValidator()
    assert validator.names() == CONTRACT_NAMES
    assert len(CONTRACT_NAMES) == 7


def test_valid_goal_passes(contract_fixtures: Path) -> None:
    ContractValidator().validate("goal", load_json(contract_fixtures / "goal.valid.json"))


def test_valid_plan_passes_including_nested_refs(contract_fixtures: Path) -> None:
    ContractValidator().validate("plan", load_json(contract_fixtures / "plan.valid.json"))


def test_unknown_field_is_rejected(contract_fixtures: Path) -> None:
    payload = load_json(contract_fixtures / "goal.unknown-field.json")
    with pytest.raises(ContractValidationError) as excinfo:
        ContractValidator().validate("goal", payload)
    assert any("priority" in issue.message for issue in excinfo.value.issues)


def test_missing_required_field_reports_path() -> None:
    payload = {"schema_version": "0.1.0"}
    issues = ContractValidator().check("goal", payload)
    assert issues
    assert all(issue.instance_path.startswith("$") for issue in issues)


def test_issue_ordering_is_deterministic(contract_fixtures: Path) -> None:
    payload = dict(load_json(contract_fixtures / "goal.valid.json"))
    del payload["objective"]
    payload["bogus"] = 1
    validator = ContractValidator()
    assert validator.check("goal", payload) == validator.check("goal", payload)


def test_unknown_contract_name_raises() -> None:
    with pytest.raises(KeyError):
        ContractValidator().check("nonexistent", {})


def test_wrong_schema_version_rejected(contract_fixtures: Path) -> None:
    payload = dict(load_json(contract_fixtures / "goal.valid.json"))
    payload["schema_version"] = "0.2.0"
    assert ContractValidator().check("goal", payload)


def test_canonical_serialization_is_stable() -> None:
    a = {"b": 1, "a": [2, 1], "nested": {"y": None, "x": "é"}}
    b = {"nested": {"x": "é", "y": None}, "a": [2, 1], "b": 1}
    assert canonical_dumps(a) == canonical_dumps(b)
    assert "\n" not in canonical_dumps(a)
