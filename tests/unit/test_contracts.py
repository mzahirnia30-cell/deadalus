import json
import math
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from core.contracts.errors import (
    ContractValidationError,
    DuplicateKeyError,
    NonFiniteNumberError,
    SchemaNotFoundError,
)
from core.contracts.registry import CONTRACT_NAMES, PHASE1_CONTRACT_NAMES, SchemaRegistry
from core.contracts.serialization import canonical_bytes, canonical_text, load_json, loads_json
from core.contracts.validation import ContractValidator


def test_all_contract_schemas_are_draft_2020_12_valid() -> None:
    registry = SchemaRegistry()
    assert set(registry.names()) == set(CONTRACT_NAMES)
    assert len(PHASE1_CONTRACT_NAMES) == 7
    assert set(PHASE1_CONTRACT_NAMES) < set(CONTRACT_NAMES)
    for name in CONTRACT_NAMES:
        schema = registry.get(name)
        assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
        Draft202012Validator.check_schema(schema)


def test_registry_returns_defensive_copies() -> None:
    registry = SchemaRegistry()
    schema = registry.get("goal")
    schema["title"] = "mutated"
    assert registry.get("goal")["title"] == "Goal"


def test_unknown_schema_name_is_explicit() -> None:
    with pytest.raises(SchemaNotFoundError, match="unknown"):
        SchemaRegistry().get("unknown")


@pytest.mark.parametrize("contract_name", CONTRACT_NAMES)
def test_valid_contract_fixture_passes(contract_fixtures: Path, contract_name: str) -> None:
    instance = load_json(contract_fixtures / f"{contract_name}.valid.json")
    ContractValidator().validate(contract_name, instance)


def test_unknown_field_is_rejected_with_structured_issues(contract_fixtures: Path) -> None:
    instance = load_json(contract_fixtures / "goal.unknown-field.json")
    with pytest.raises(ContractValidationError) as caught:
        ContractValidator().validate("goal", instance)
    assert caught.value.contract_name == "goal"
    assert caught.value.issues[0].validator == "additionalProperties"
    assert caught.value.issues[0].instance_path == "$"


def test_missing_required_field_is_rejected(contract_fixtures: Path) -> None:
    instance = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(instance, dict)
    del instance["objective"]
    with pytest.raises(ContractValidationError) as caught:
        ContractValidator().validate("goal", instance)
    assert any(issue.validator == "required" for issue in caught.value.issues)


def test_wrong_schema_version_rejected(contract_fixtures: Path) -> None:
    instance = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(instance, dict)
    instance["schema_version"] = "0.2.0"
    assert not ContractValidator().is_valid("goal", instance)


def test_issue_ordering_is_deterministic(contract_fixtures: Path) -> None:
    instance = load_json(contract_fixtures / "goal.valid.json")
    assert isinstance(instance, dict)
    del instance["objective"]
    instance["bogus"] = 1
    validator = ContractValidator()
    with pytest.raises(ContractValidationError) as first:
        validator.validate("goal", instance)
    with pytest.raises(ContractValidationError) as second:
        validator.validate("goal", instance)
    assert first.value.issues == second.value.issues


def test_schema_resources_are_valid_json() -> None:
    registry = SchemaRegistry()
    for name in registry.names():
        json.dumps(registry.get(name), allow_nan=False)


def test_canonical_text_is_sorted_compact_and_stable() -> None:
    first = {"z": [3, 2, 1], "a": {"unicode": "Δ", "flag": True}}
    second = {"a": {"flag": True, "unicode": "Δ"}, "z": [3, 2, 1]}
    expected = '{"a":{"flag":true,"unicode":"Δ"},"z":[3,2,1]}'
    assert canonical_text(first) == expected
    assert canonical_text(second) == expected
    assert canonical_bytes(first) == expected.encode("utf-8")


@pytest.mark.parametrize("value", [math.nan, math.inf, -math.inf])
def test_canonical_serialization_rejects_non_finite_numbers(value: float) -> None:
    with pytest.raises(NonFiniteNumberError):
        canonical_text({"value": value})


def test_json_parser_rejects_non_finite_constants() -> None:
    with pytest.raises(NonFiniteNumberError):
        loads_json('{"value":NaN}')


def test_json_parser_rejects_duplicate_keys() -> None:
    with pytest.raises(DuplicateKeyError, match="id"):
        loads_json('{"id":"first","id":"second"}')


def test_file_loader_rejects_duplicate_keys(contract_fixtures: Path) -> None:
    with pytest.raises(DuplicateKeyError):
        load_json(contract_fixtures / "duplicate-key.json")
