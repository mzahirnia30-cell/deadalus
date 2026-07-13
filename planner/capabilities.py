"""Versioned capability registry for the deterministic planner and executor.

The planner may only reference capabilities that exist here; it never invents
capabilities. Each capability is versioned and declares its input/output
contracts, risk level, and validation method (ADR-0011), so capabilities are
discoverable and replaceable without touching the core. The registry is a plain
in-memory lookup with no I/O and no vendor coupling.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Literal

RiskLevel = Literal["low", "medium", "high", "critical"]
ValidationMethod = Literal["schema", "simulation", "observed_state", "manual"]


@dataclass(frozen=True, slots=True)
class Capability:
    """A versioned capability and the action types it provides.

    ``capability_id`` and ``action_types`` keep their original positional
    meaning; the remaining fields are Phase 2 metadata with safe defaults so
    Phase 1 call sites stay valid.
    """

    capability_id: str
    action_types: frozenset[str]
    version: str = "0.1.0"
    input_contract: str = "https://daedalus.local/contracts/action/0.1.0"
    output_contract: str = "https://daedalus.local/contracts/execution-trace/0.1.0"
    risk_level: RiskLevel = "low"
    validation_method: ValidationMethod = "schema"
    description: str = ""
    tags: frozenset[str] = field(default_factory=frozenset)


class CapabilityRegistry:
    """An explicit, replaceable set of known capabilities.

    Registration is last-write-wins by ``capability_id``, which makes any
    capability replaceable by a newer implementation without changing callers.
    """

    def __init__(self, capabilities: Iterable[Capability] = ()) -> None:
        self._by_id: dict[str, Capability] = {cap.capability_id: cap for cap in capabilities}

    def register(self, capability: Capability) -> None:
        self._by_id[capability.capability_id] = capability

    def get(self, capability_id: str) -> Capability | None:
        return self._by_id.get(capability_id)

    def supports(self, capability_id: str, action_type: str) -> bool:
        capability = self._by_id.get(capability_id)
        return capability is not None and action_type in capability.action_types

    def ids(self) -> tuple[str, ...]:
        return tuple(sorted(self._by_id))

    def capabilities(self) -> tuple[Capability, ...]:
        """All registered capabilities in deterministic (id-sorted) order."""
        return tuple(self._by_id[cid] for cid in self.ids())

    def find_by_action(self, action_type: str) -> tuple[Capability, ...]:
        """Discover capabilities providing ``action_type`` (deterministic order)."""
        return tuple(cap for cap in self.capabilities() if action_type in cap.action_types)

    def riskier_than(self, level: RiskLevel) -> tuple[Capability, ...]:
        """Capabilities whose risk strictly exceeds ``level`` (for gating)."""
        ranking: dict[str, int] = {"low": 0, "medium": 1, "high": 2, "critical": 3}
        threshold = ranking[level]
        return tuple(cap for cap in self.capabilities() if ranking[cap.risk_level] > threshold)
