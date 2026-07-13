"""Structural validation of contract envelopes (JSON Schema Draft 2020-12).

Each of the seven versioned contracts lives in ``core/contracts/schemas`` as a
standalone schema with a stable ``$id``. Validation is strict: unknown fields
are rejected (``additionalProperties: false``) and all findings are reported
together as deterministic, sorted :class:`~core.contracts.errors.SchemaIssue`
records. This layer proves envelopes are *well-formed*; cross-envelope
consistency belongs to :mod:`core.validation.semantic`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from core.contracts.errors import ContractValidationError, SchemaIssue

CONTRACT_NAMES: tuple[str, ...] = (
    "action",
    "error",
    "execution-trace",
    "goal",
    "plan",
    "task",
    "validation-report",
)

_SCHEMA_DIR = Path(__file__).resolve().parent / "schemas"


def _format_path(parts: tuple[str | int, ...]) -> str:
    rendered = "$"
    for part in parts:
        rendered += f"[{part}]" if isinstance(part, int) else f".{part}"
    return rendered


class ContractValidator:
    """Validate instances against the versioned DAEDALUS contract schemas."""

    def __init__(self, schema_dir: Path | None = None) -> None:
        directory = schema_dir or _SCHEMA_DIR
        self._schemas: dict[str, dict[str, Any]] = {}
        for name in CONTRACT_NAMES:
            raw = (directory / f"{name}.schema.json").read_text(encoding="utf-8")
            self._schemas[name] = json.loads(raw)
        registry = Registry().with_resources(
            (schema["$id"], Resource.from_contents(schema)) for schema in self._schemas.values()
        )
        self._validators: dict[str, Draft202012Validator] = {
            name: Draft202012Validator(schema, registry=registry)
            for name, schema in self._schemas.items()
        }

    def names(self) -> tuple[str, ...]:
        """Return the supported contract names."""
        return CONTRACT_NAMES

    def schema(self, name: str) -> dict[str, Any]:
        """Return the raw schema document for ``name``."""
        return self._schemas[name]

    def check(self, name: str, instance: Any) -> tuple[SchemaIssue, ...]:
        """Return deterministic, sorted findings (empty tuple = valid)."""
        if name not in self._validators:
            raise KeyError(f"unknown contract {name!r}; known: {sorted(self._validators)}")
        issues = [
            SchemaIssue(
                instance_path=_format_path(tuple(error.absolute_path)),
                schema_path="/".join(str(part) for part in error.absolute_schema_path),
                message=error.message,
            )
            for error in self._validators[name].iter_errors(instance)
        ]
        return tuple(
            sorted(issues, key=lambda item: (item.instance_path, item.schema_path, item.message))
        )

    def validate(self, name: str, instance: Any) -> None:
        """Raise :class:`ContractValidationError` when ``instance`` is invalid."""
        issues = self.check(name, instance)
        if issues:
            raise ContractValidationError(name, issues)
