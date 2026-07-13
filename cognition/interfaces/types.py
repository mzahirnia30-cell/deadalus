"""Versioned interface types for cognitive kernels (Phase 3).

Kernels communicate only through these plain data shapes and contract envelopes.
No kernel imports another kernel's implementation module.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

KERNEL_INTERFACE_VERSION = "0.1.0"

Zone = Literal["comfort", "fear", "learning", "growth"]
EvidenceStrength = Literal["A", "B", "C"]
ApprovalState = Literal["pending", "approved", "rejected"]
KnowledgeState = Literal[
    "observation",
    "hypothesis",
    "experiment",
    "validated",
    "rule",
    "capability",
]


@dataclass(frozen=True, slots=True)
class ExecutionSnapshot:
    """Versioned input bundle for experience capture (interface v0.1.0)."""

    execution_id: str
    goal: dict[str, Any]
    plan: dict[str, Any]
    trace: dict[str, Any] | None
    validation_report: dict[str, Any] | None
    confidence: int
    duration_ms: int
    planner_version: str
    capability_versions: tuple[tuple[str, str], ...]
    execution_order: tuple[str, ...]
    errors: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()
    observed_behaviour: tuple[str, ...] = ()
    unexpected_behaviour: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class GrowthSignals:
    """Inputs for dynamic zone classification (interface v0.1.0)."""

    subject: str
    confidence: int
    failure_rate: float
    novelty: float
    risk_level: Literal["low", "medium", "high", "critical"]
    historical_success_rate: float
    evidence_strength: EvidenceStrength
    previous_zone: Zone | None = None
