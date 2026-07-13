"""Execution adapters: the only seam between DAEDALUS and external tools.

The execution core is tool-agnostic by rule (ADR-0012): it never imports or
mentions a concrete tool. A Blender adapter, shell adapter, or HTTP adapter
would implement :class:`ExecutionAdapter` in its own integration package and be
registered at composition time. :class:`SimulatedAdapter` is the only adapter
shipped here; it is deterministic and performs **no external side effects**.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any

_EMPTY: Mapping[str, Any] = MappingProxyType({})


@dataclass(frozen=True, slots=True)
class ActionOutcome:
    """Explicit result of executing one action (never an exception for expected failures)."""

    ok: bool
    output: Mapping[str, Any] = field(default_factory=lambda: _EMPTY)
    error: Mapping[str, Any] | None = None


class ExecutionAdapter(ABC):
    """Contract every execution backend must satisfy."""

    @property
    @abstractmethod
    def capability_id(self) -> str:
        """The capability this adapter provides."""

    @abstractmethod
    def supports(self, action_type: str) -> bool:
        """Whether this adapter can execute ``action_type``."""

    @abstractmethod
    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        """Execute an Action envelope and return an explicit outcome."""


class SimulatedAdapter(ExecutionAdapter):
    """Deterministic, side-effect-free adapter for simulation runs.

    Succeeds for every supported action type unless the type is listed in
    ``failing_action_types``, which deterministically simulates a failure —
    useful for validating error paths without any real tool.
    """

    def __init__(
        self,
        capability_id: str,
        action_types: Iterable[str],
        *,
        failing_action_types: Iterable[str] = (),
    ) -> None:
        self._capability_id = capability_id
        self._action_types = frozenset(action_types)
        self._failing = frozenset(failing_action_types)

    @property
    def capability_id(self) -> str:
        return self._capability_id

    def supports(self, action_type: str) -> bool:
        return action_type in self._action_types

    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        action_type = str(action.get("action_type", ""))
        if not self.supports(action_type):
            return ActionOutcome(
                ok=False,
                error={
                    "code": "UNSUPPORTED_ACTION",
                    "message": f"adapter {self._capability_id!r} does not support "
                    f"action {action_type!r}",
                },
            )
        if action_type in self._failing:
            return ActionOutcome(
                ok=False,
                error={
                    "code": "SIMULATED_FAILURE",
                    "message": f"action {action_type!r} configured to fail in simulation",
                },
            )
        return ActionOutcome(
            ok=True,
            output=MappingProxyType(
                {
                    "simulated": True,
                    "action_id": action.get("id"),
                    "action_type": action_type,
                    "parameters_echo": dict(action.get("parameters", {})),
                }
            ),
        )


class AdapterRegistry:
    """Registry of execution adapters keyed by capability id (last write wins)."""

    def __init__(self, adapters: Iterable[ExecutionAdapter] = ()) -> None:
        self._by_capability: dict[str, ExecutionAdapter] = {
            adapter.capability_id: adapter for adapter in adapters
        }

    def register(self, adapter: ExecutionAdapter) -> None:
        self._by_capability[adapter.capability_id] = adapter

    def get(self, capability_id: str) -> ExecutionAdapter | None:
        return self._by_capability.get(capability_id)

    def ids(self) -> tuple[str, ...]:
        return tuple(sorted(self._by_capability))
