"""Registry for packaged DAEDALUS JSON contract schemas.

The first seven names are the frozen Phase 1 envelopes recovered from the
original repository. ``execution-trace`` is an additive Phase 2 contract
(ADR-0012): a new envelope, not a change to any existing one.
"""

from copy import deepcopy
from importlib.resources import files
from typing import Any, Final

from core.contracts.errors import SchemaNotFoundError
from core.contracts.serialization import loads_json

PHASE1_CONTRACT_NAMES: Final[tuple[str, ...]] = (
    "action",
    "execution-result",
    "goal",
    "observation",
    "plan",
    "task",
    "validation-report",
)

PHASE2_CONTRACT_NAMES: Final[tuple[str, ...]] = ("execution-trace",)

COGNITION_CONTRACT_NAMES: Final[tuple[str, ...]] = (
    "experience-record",
    "reflection-report",
    "meta-cognition-report",
    "knowledge-proposal",
    "improvement-proposal",
    "research-task",
    "engineering-metrics",
    "growth-state",
    "confidence-calibration",
)

CONTRACT_NAMES: Final[tuple[str, ...]] = (
    *PHASE1_CONTRACT_NAMES,
    *PHASE2_CONTRACT_NAMES,
    *COGNITION_CONTRACT_NAMES,
)


class SchemaRegistry:
    """Load immutable schema resources and return defensive copies."""

    def __init__(self) -> None:
        self._schemas = {name: self._load(name) for name in CONTRACT_NAMES}

    @staticmethod
    def _load(name: str) -> dict[str, Any]:
        resource = files("core.contracts.schemas").joinpath(f"{name}.schema.json")
        schema = loads_json(resource.read_text(encoding="utf-8"))
        if not isinstance(schema, dict):
            raise TypeError(f"schema resource is not an object: {name}")
        return schema

    def names(self) -> tuple[str, ...]:
        """Return registered contract names in stable order."""
        return CONTRACT_NAMES

    def get(self, name: str) -> dict[str, Any]:
        """Return a defensive copy of a registered schema."""
        try:
            return deepcopy(self._schemas[name])
        except KeyError as error:
            raise SchemaNotFoundError(f"unknown contract schema: {name}") from error

    def all(self) -> dict[str, dict[str, Any]]:
        """Return defensive copies of all schemas keyed by contract name."""
        return {name: self.get(name) for name in CONTRACT_NAMES}
