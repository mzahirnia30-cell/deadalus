"""Deterministic semantic validation for DAEDALUS plans.

Layered above the structural ``ContractValidator`` (Draft 2020-12) and below any
execution. It aggregates *semantic* findings the schema cannot express:

* contract version compatibility (:mod:`core.versioning.compatibility`),
* task-id / dependency / acyclicity integrity (:mod:`core.graph.task_graph`),
* Goal/Task/Action cross-references and duplicate action ids.

The validator returns explicit values (it never hides expected failures as
exceptions) via :class:`SemanticValidationResult`. It deliberately does **not**
emit the ``validation-report`` contract: that envelope models post-execution
observed-state validation (ADR-0004) and requires observations plus per-criterion
checks, which pre-execution static analysis does not have. Results are
deterministic: issues are sorted by ``(code, location, message)``.

See ``docs/adr/ADR-0008-semantic-validation-layer.md``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from core.contracts.errors import ContractValidationError
from core.contracts.validation import ContractValidator
from core.graph.task_graph import analyze_tasks
from core.versioning.compatibility import ContractCompatibilityChecker


@dataclass(frozen=True, slots=True)
class SemanticIssue:
    """A stable, transport-neutral semantic finding."""

    code: str
    location: str
    message: str


@dataclass(frozen=True, slots=True)
class SemanticValidationResult:
    """Explicit result of semantic plan validation (not a wire contract).

    The ``validation-report`` envelope is intentionally *not* produced here: it
    models post-execution observed-state validation (ADR-0004) and requires at
    least one observation plus per-criterion checks. Pre-execution static
    analysis has neither, so callers receive this dedicated value instead.
    """

    ok: bool
    issues: tuple[SemanticIssue, ...]


def _sort_key(issue: SemanticIssue) -> tuple[str, str, str]:
    return (issue.code, issue.location, issue.message)


def _as_mappings(value: Any) -> list[Mapping[str, Any]]:
    if isinstance(value, (str, bytes)) or not isinstance(value, Sequence):
        return []
    return [item for item in value if isinstance(item, Mapping)]


def _as_str_list(value: Any) -> list[str]:
    if isinstance(value, (str, bytes)) or not isinstance(value, Sequence):
        return []
    return [item for item in value if isinstance(item, str)]


class PlanSemanticValidator:
    """Validate a Plan envelope semantically against its parts."""

    def __init__(
        self,
        *,
        validator: ContractValidator | None = None,
        compatibility: ContractCompatibilityChecker | None = None,
    ) -> None:
        self._validator = validator or ContractValidator()
        self._compatibility = compatibility or ContractCompatibilityChecker()

    # -- public API ------------------------------------------------------

    def validate(
        self, plan: Mapping[str, Any], *, goal: Mapping[str, Any] | None = None
    ) -> SemanticValidationResult:
        """Return an explicit pass/fail result with deterministic findings."""
        issues = self.validate_plan(plan, goal=goal)
        return SemanticValidationResult(ok=not issues, issues=issues)

    def validate_plan(
        self, plan: Mapping[str, Any], *, goal: Mapping[str, Any] | None = None
    ) -> tuple[SemanticIssue, ...]:
        """Return a deterministic, de-duplicated tuple of findings (empty = valid)."""
        issues: list[SemanticIssue] = []
        issues.extend(self._structural(plan, goal))
        issues.extend(self._compatibility_issues(plan, goal))
        issues.extend(self._graph_issues(plan))
        issues.extend(self._cross_reference_issues(plan, goal))
        return tuple(sorted(set(issues), key=_sort_key))

    # -- internal checks -------------------------------------------------

    def _structural(
        self, plan: Mapping[str, Any], goal: Mapping[str, Any] | None
    ) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        envelopes: list[tuple[str, Mapping[str, Any], str]] = [("plan", plan, "plan")]
        if goal is not None:
            envelopes.append(("goal", goal, "goal"))
        for name, instance, location in envelopes:
            try:
                self._validator.validate(name, instance)
            except ContractValidationError as exc:
                for schema_issue in exc.issues:
                    tail = schema_issue.instance_path.lstrip("$")
                    issues.append(
                        SemanticIssue(
                            code="schema",
                            location=f"{location}{tail}",
                            message=f"{name}: {schema_issue.message}",
                        )
                    )
        return issues

    def _compatibility_issues(
        self, plan: Mapping[str, Any], goal: Mapping[str, Any] | None
    ) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        for name, instance, location in self._all_envelopes(plan, goal):
            result = self._compatibility.check_instance(name, instance)
            if not result.supported:
                issues.append(SemanticIssue("unsupported_version", location, result.reason))
        return issues

    def _graph_issues(self, plan: Mapping[str, Any]) -> list[SemanticIssue]:
        analysis = analyze_tasks(_as_mappings(plan.get("tasks")))
        return [
            SemanticIssue(item.code, f"tasks{item.location}", item.message)
            for item in analysis.issues
        ]

    def _cross_reference_issues(
        self, plan: Mapping[str, Any], goal: Mapping[str, Any] | None
    ) -> list[SemanticIssue]:
        issues: list[SemanticIssue] = []
        tasks = _as_mappings(plan.get("tasks"))
        actions = _as_mappings(plan.get("actions"))
        task_ids: set[str] = {str(t["id"]) for t in tasks if isinstance(t.get("id"), str)}
        plan_goal_id = plan.get("goal_id")

        action_ids: set[str] = set()
        for index, action in enumerate(actions):
            aid = action.get("id")
            if isinstance(aid, str):
                if aid in action_ids:
                    issues.append(
                        SemanticIssue(
                            "duplicate_action_id", aid, f"action id {aid!r} defined more than once"
                        )
                    )
                action_ids.add(aid)
            ref = action.get("task_id")
            if isinstance(ref, str) and ref not in task_ids:
                issues.append(
                    SemanticIssue(
                        "dangling_action_task",
                        f"actions[{index}]",
                        f"action {aid!r} references unknown task {ref!r}",
                    )
                )

        for index, task in enumerate(tasks):
            tid = task.get("id")
            task_goal = task.get("goal_id")
            if (
                isinstance(plan_goal_id, str)
                and isinstance(task_goal, str)
                and task_goal != plan_goal_id
            ):
                issues.append(
                    SemanticIssue(
                        "goal_id_mismatch",
                        f"tasks[{index}]",
                        f"task {tid!r} goal_id {task_goal!r} != plan goal_id {plan_goal_id!r}",
                    )
                )
            for ref in _as_str_list(task.get("action_ids")):
                if ref not in action_ids:
                    issues.append(
                        SemanticIssue(
                            "dangling_task_action",
                            f"tasks[{index}]",
                            f"task {tid!r} references unknown action {ref!r}",
                        )
                    )

        if goal is not None:
            goal_id = goal.get("id")
            if (
                isinstance(plan_goal_id, str)
                and isinstance(goal_id, str)
                and plan_goal_id != goal_id
            ):
                issues.append(
                    SemanticIssue(
                        "goal_id_mismatch",
                        "goal_id",
                        f"plan goal_id {plan_goal_id!r} != goal id {goal_id!r}",
                    )
                )
        return issues

    def _all_envelopes(
        self, plan: Mapping[str, Any], goal: Mapping[str, Any] | None
    ) -> list[tuple[str, Mapping[str, Any], str]]:
        items: list[tuple[str, Mapping[str, Any], str]] = [("plan", plan, "plan")]
        if goal is not None:
            items.append(("goal", goal, "goal"))
        items.extend(
            ("task", task, f"tasks[{index}]")
            for index, task in enumerate(_as_mappings(plan.get("tasks")))
        )
        items.extend(
            ("action", action, f"actions[{index}]")
            for index, action in enumerate(_as_mappings(plan.get("actions")))
        )
        return items
