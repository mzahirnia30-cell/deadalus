"""Deterministic declarative Planner Core.

Compiles a validated :class:`~planner.specification.PlanSpecification` into
contract-valid Plan, Task, and Action envelopes, then validates the result. It
performs NO AI reasoning, inference, or natural-language interpretation; it
invents no tasks or capabilities; and it executes nothing (see
``docs/adr/ADR-0010-deterministic-declarative-planner.md``). Missing or
unsupported information is reported, never guessed.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from core.graph.task_graph import analyze_tasks
from core.validation.semantic import (
    PlanSemanticValidator,
    SemanticIssue,
    SemanticValidationResult,
)
from planner.capabilities import CapabilityRegistry
from planner.specification import PlanSpecification


@dataclass(frozen=True, slots=True)
class PlanResult:
    """Explicit compiler result: ``plan`` is present only when valid."""

    ok: bool
    plan: dict[str, Any] | None
    execution_order: tuple[str, ...]
    validation: SemanticValidationResult


class PlannerCore:
    """Deterministic declarative compiler: specification -> validated Plan."""

    def __init__(
        self,
        capabilities: CapabilityRegistry,
        *,
        validator: PlanSemanticValidator | None = None,
    ) -> None:
        self._capabilities = capabilities
        self._validator = validator or PlanSemanticValidator()

    def compile(
        self, specification: PlanSpecification, *, goal: Mapping[str, Any] | None = None
    ) -> PlanResult:
        """Compile a specification into a validated Plan, or an explicit failure."""
        plan = self._assemble_plan(specification)
        issues = list(self._check_capabilities(specification))
        issues.extend(self._validator.validate_plan(plan, goal=goal))
        ordered = tuple(
            sorted(set(issues), key=lambda issue: (issue.code, issue.location, issue.message))
        )
        result = SemanticValidationResult(ok=not ordered, issues=ordered)
        analysis = analyze_tasks(plan["tasks"])
        return PlanResult(
            ok=result.ok,
            plan=plan if result.ok else None,
            execution_order=analysis.order if result.ok else (),
            validation=result,
        )

    def _check_capabilities(self, specification: PlanSpecification) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        for task in specification.tasks:
            for index, action in enumerate(task.actions):
                if not self._capabilities.supports(action.capability_id, action.action_type):
                    issues.append(
                        SemanticIssue(
                            "unknown_capability",
                            f"tasks.{task.id}.actions[{index}]",
                            f"capability {action.capability_id!r} does not provide "
                            f"action {action.action_type!r}",
                        )
                    )
        return issues

    def _assemble_plan(self, specification: PlanSpecification) -> dict[str, Any]:
        tasks: list[dict[str, Any]] = []
        actions: list[dict[str, Any]] = []
        for task in specification.tasks:
            action_ids: list[str] = []
            for index, action in enumerate(task.actions):
                action_id = action.id or f"{task.id}-a{index + 1}"
                action_ids.append(action_id)
                actions.append(
                    {
                        "schema_version": "0.1.0",
                        "id": action_id,
                        "run_id": specification.run_id,
                        "correlation_id": specification.correlation_id,
                        "created_at": specification.created_at,
                        "task_id": task.id,
                        "capability_id": action.capability_id,
                        "action_type": action.action_type,
                        "payload_schema": action.payload_schema,
                        "parameters": dict(action.parameters),
                        "timeout_ms": action.timeout_ms,
                    }
                )
            tasks.append(
                {
                    "schema_version": "0.1.0",
                    "id": task.id,
                    "run_id": specification.run_id,
                    "correlation_id": specification.correlation_id,
                    "created_at": specification.created_at,
                    "goal_id": specification.goal_id,
                    "kind": task.kind,
                    "depends_on": list(task.depends_on),
                    "state": "PENDING",
                    "action_ids": action_ids,
                }
            )
        planner = {"name": specification.planner_name, "version": specification.planner_version}
        return {
            "schema_version": "0.1.0",
            "id": f"plan-{specification.goal_id}",
            "run_id": specification.run_id,
            "correlation_id": specification.correlation_id,
            "created_at": specification.created_at,
            "goal_id": specification.goal_id,
            "planner": planner,
            "tasks": tasks,
            "actions": actions,
        }
