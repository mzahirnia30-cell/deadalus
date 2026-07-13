"""Draft 2020-12 structural validation for DAEDALUS contracts."""

from collections.abc import Iterable
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError
from referencing import Registry, Resource

from core.contracts.errors import ContractValidationError, ValidationIssue
from core.contracts.registry import SchemaRegistry


def _json_path(parts: Iterable[Any]) -> str:
    path = "$"
    for part in parts:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}"
    return path


def _schema_path(parts: Iterable[Any]) -> str:
    return "/".join(str(part) for part in parts)


def _issue(error: ValidationError) -> ValidationIssue:
    return ValidationIssue(
        instance_path=_json_path(error.absolute_path),
        schema_path=_schema_path(error.absolute_schema_path),
        validator=str(error.validator),
        message=error.message,
        validator_value=error.validator_value,
    )


class ContractValidator:
    """Validate instances against packaged Draft 2020-12 schemas.

    This validator performs structural schema validation only. Cross-reference
    and compatibility policy validation belong to the semantic layer
    (:mod:`core.validation.semantic`).
    """

    def __init__(self, schemas: SchemaRegistry | None = None) -> None:
        self._schemas = schemas or SchemaRegistry()
        self._references = Registry()
        for schema in self._schemas.all().values():
            self._references = self._references.with_resource(
                schema["$id"], Resource.from_contents(schema)
            )

    def validate(self, contract_name: str, instance: Any) -> None:
        """Raise ContractValidationError when an instance is invalid."""
        schema = self._schemas.get(contract_name)
        validator = Draft202012Validator(schema, registry=self._references)
        errors = sorted(
            validator.iter_errors(instance),
            key=lambda error: (
                tuple(str(part) for part in error.absolute_path),
                tuple(str(part) for part in error.absolute_schema_path),
                error.message,
            ),
        )
        if errors:
            raise ContractValidationError(contract_name, tuple(_issue(error) for error in errors))

    def is_valid(self, contract_name: str, instance: Any) -> bool:
        """Return whether an instance passes structural schema validation."""
        try:
            self.validate(contract_name, instance)
        except ContractValidationError:
            return False
        return True
