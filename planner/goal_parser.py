"""Structured engineering goal parser (deterministic; no natural language).

Accepts an *already structured* Goal envelope, validates it against the versioned
``goal`` contract, and returns a typed, normalized :class:`StructuredGoal`. It
does not and must not infer intent from prose: natural-language understanding is
deferred. Free-form string input is rejected with
:class:`NaturalLanguageNotSupported`.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.contracts.errors import ContractValidationError
from core.contracts.validation import ContractValidator
from core.versioning.compatibility import ContractCompatibilityChecker


class GoalParseError(ValueError):
    """Base class for structured-goal parsing failures."""


class NaturalLanguageNotSupported(GoalParseError):
    """Raised when free-form / natural-language input is supplied."""


@dataclass(frozen=True, slots=True)
class SuccessCriterion:
    """A single declarative acceptance criterion."""

    criterion_id: str
    kind: str
    expected: Any


@dataclass(frozen=True, slots=True)
class StructuredGoal:
    """A validated, typed engineering goal (no free-form intent)."""

    schema_version: str
    id: str
    run_id: str
    correlation_id: str
    created_at: str
    objective: str
    constraints: tuple[str, ...]
    success_criteria: tuple[SuccessCriterion, ...]
    metadata: Mapping[str, Any]


class StructuredGoalParser:
    """Parse and validate structured Goal envelopes deterministically."""

    def __init__(
        self,
        *,
        validator: ContractValidator | None = None,
        compatibility: ContractCompatibilityChecker | None = None,
    ) -> None:
        self._validator = validator or ContractValidator()
        self._compatibility = compatibility or ContractCompatibilityChecker()

    def parse(self, payload: object) -> StructuredGoal:
        """Return a typed goal, or raise a :class:`GoalParseError` subclass."""
        if isinstance(payload, (str, bytes)):
            raise NaturalLanguageNotSupported(
                "the goal parser requires a structured Goal object, not free-form text; "
                "natural-language planning is deferred by the roadmap"
            )
        if not isinstance(payload, Mapping):
            raise GoalParseError("goal must be a JSON object (mapping)")

        compat = self._compatibility.check_instance("goal", payload)
        if not compat.supported:
            raise GoalParseError(f"unsupported goal contract version: {compat.reason}")

        try:
            self._validator.validate("goal", payload)
        except ContractValidationError as exc:
            raise GoalParseError(str(exc)) from exc

        return StructuredGoal(
            schema_version=str(payload["schema_version"]),
            id=str(payload["id"]),
            run_id=str(payload["run_id"]),
            correlation_id=str(payload["correlation_id"]),
            created_at=str(payload["created_at"]),
            objective=str(payload["objective"]),
            constraints=tuple(str(item) for item in payload.get("constraints", [])),
            success_criteria=tuple(
                _criterion(item) for item in payload.get("success_criteria", [])
            ),
            metadata=dict(payload.get("metadata", {})),
        )


def _criterion(raw: Any) -> SuccessCriterion:
    if not isinstance(raw, Mapping):
        raise GoalParseError("each success_criteria entry must be an object")
    return SuccessCriterion(
        criterion_id=str(raw.get("criterion_id", "")),
        kind=str(raw.get("kind", "")),
        expected=raw.get("expected"),
    )
