"""Structured, declarative plan specification consumed by the planner.

This is the planner's *input*: an explicit, caller-authored description of tasks,
their dependencies, and the actions they run. It is a plain internal type, not a
wire contract, so it introduces no change to the seven frozen envelopes. The
planner compiles it into contract-valid Plan/Task/Action envelopes; it never
derives tasks from free-form text.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class ActionSpec:
    """A declarative action bound to a registered capability."""

    capability_id: str
    action_type: str
    payload_schema: str
    parameters: Mapping[str, Any]
    timeout_ms: int
    id: str | None = None


@dataclass(frozen=True, slots=True)
class TaskSpec:
    """A declarative task with explicit dependencies and actions."""

    id: str
    kind: str
    actions: tuple[ActionSpec, ...] = ()
    depends_on: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class PlanSpecification:
    """The full declarative specification the planner compiles into a Plan."""

    goal_id: str
    run_id: str
    correlation_id: str
    created_at: str
    tasks: tuple[TaskSpec, ...]
    planner_name: str = "deterministic"
    planner_version: str = "0.1.0"
