"""Typed failures for DAEDALUS contract processing."""

from dataclasses import dataclass
from typing import Any


class ContractError(ValueError):
    """Base class for expected contract failures."""


class DuplicateKeyError(ContractError):
    """Raised when a JSON object contains a duplicate key."""


class NonFiniteNumberError(ContractError):
    """Raised when JSON data contains NaN or infinity."""


class SchemaNotFoundError(ContractError):
    """Raised when a requested contract schema is not registered."""


@dataclass(frozen=True, slots=True)
class ValidationIssue:
    """A stable, transport-neutral schema validation issue."""

    instance_path: str
    schema_path: str
    validator: str
    message: str
    validator_value: Any


class ContractValidationError(ContractError):
    """Raised when an instance fails its registered contract schema."""

    def __init__(self, contract_name: str, issues: tuple[ValidationIssue, ...]) -> None:
        self.contract_name = contract_name
        self.issues = issues
        summary = "; ".join(f"{issue.instance_path}: {issue.message}" for issue in issues)
        super().__init__(f"{contract_name} contract validation failed: {summary}")
