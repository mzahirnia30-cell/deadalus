"""Explicit, structured contract validation errors.

Failures are reported as data (:class:`SchemaIssue`) so callers can render,
aggregate, or transport them; the exception message is a deterministic summary.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class SchemaIssue:
    """A single structural validation finding against a JSON Schema."""

    instance_path: str
    schema_path: str
    message: str


class ContractValidationError(ValueError):
    """Raised when an instance violates a versioned contract schema."""

    def __init__(self, contract: str, issues: Sequence[SchemaIssue]) -> None:
        self.contract = contract
        self.issues: tuple[SchemaIssue, ...] = tuple(issues)
        summary = "; ".join(f"{issue.instance_path}: {issue.message}" for issue in self.issues)
        super().__init__(f"contract {contract!r} validation failed: {summary}")
