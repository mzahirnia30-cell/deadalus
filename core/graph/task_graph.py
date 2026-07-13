"""Deterministic task-graph construction and analysis.

Represents a plan's tasks as a directed graph and validates the properties the
platform architecture assigns to the Task Graph subsystem: task-id integrity,
dependency integrity, and acyclicity (see
``docs/architecture/PLATFORM-ARCHITECTURE.md``).

Cross-references between tasks and actions, unsupported capabilities, and version
policy are intentionally *out of scope* here; they belong to the semantic
validation layer (:mod:`core.validation.semantic`) which composes this module.

All functions are pure and deterministic: issue ordering and topological order
are stable for identical input.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class GraphIssue:
    """A stable, transport-neutral task-graph finding."""

    code: str
    location: str
    message: str


@dataclass(frozen=True, slots=True)
class TaskGraph:
    """An immutable directed graph of task ids and their dependency edges."""

    nodes: tuple[str, ...]
    edges: Mapping[str, tuple[str, ...]]


@dataclass(frozen=True, slots=True)
class GraphAnalysis:
    """Result of analysing a task list: the graph, findings, and topo order."""

    graph: TaskGraph
    issues: tuple[GraphIssue, ...]
    order: tuple[str, ...]

    @property
    def is_dag(self) -> bool:
        """True when no dependency cycle was detected."""
        return all(issue.code != "cycle" for issue in self.issues)

    @property
    def ok(self) -> bool:
        """True when the task list has no structural graph issues."""
        return not self.issues


def _task_id(task: Mapping[str, Any]) -> str | None:
    value = task.get("id")
    return value if isinstance(value, str) else None


def _dependencies(task: Mapping[str, Any]) -> list[str]:
    raw = task.get("depends_on", [])
    if isinstance(raw, (str, bytes)) or not isinstance(raw, Sequence):
        return []
    return [dep for dep in raw if isinstance(dep, str)]


def analyze_tasks(tasks: Sequence[Mapping[str, Any]]) -> GraphAnalysis:
    """Build and analyse the dependency graph for a sequence of task envelopes."""
    issues: list[GraphIssue] = []

    # 1. Node identity + duplicate detection (first-seen order is preserved).
    ordered_ids: list[str] = []
    seen: set[str] = set()
    duplicates: set[str] = set()
    for index, task in enumerate(tasks):
        tid = _task_id(task)
        if tid is None:
            issues.append(
                GraphIssue("missing_task_id", f"[{index}]", "task is missing a string id")
            )
            continue
        if tid in seen:
            duplicates.add(tid)
        else:
            seen.add(tid)
            ordered_ids.append(tid)
    for tid in sorted(duplicates):
        issues.append(
            GraphIssue("duplicate_task_id", tid, f"task id {tid!r} is defined more than once")
        )

    # 2. Edges + missing-dependency detection.
    edges: dict[str, tuple[str, ...]] = {}
    for task in tasks:
        tid = _task_id(task)
        if tid is None or tid not in seen:
            continue
        deps = _dependencies(task)
        edges.setdefault(tid, tuple(deps))
        for dep in deps:
            if dep not in seen:
                issues.append(
                    GraphIssue(
                        "missing_dependency",
                        tid,
                        f"task {tid!r} depends on unknown task {dep!r}",
                    )
                )

    graph = TaskGraph(nodes=tuple(ordered_ids), edges=edges)

    # 3. Cycle detection + topological order via Kahn's algorithm (sorted ties).
    order = _topological_order(ordered_ids, edges, issues)
    return GraphAnalysis(graph=graph, issues=tuple(issues), order=order)


def _topological_order(
    nodes: Sequence[str],
    edges: Mapping[str, tuple[str, ...]],
    issues: list[GraphIssue],
) -> tuple[str, ...]:
    node_set = set(nodes)
    indegree: dict[str, int] = dict.fromkeys(nodes, 0)
    successors: dict[str, list[str]] = {node: [] for node in nodes}
    for node in nodes:
        for dep in edges.get(node, ()):  # dep must precede node
            if dep in node_set:
                indegree[node] += 1
                successors[dep].append(node)

    ready = sorted(node for node in nodes if indegree[node] == 0)
    order: list[str] = []
    while ready:
        current = ready.pop(0)
        order.append(current)
        for nxt in sorted(successors[current]):
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                ready.append(nxt)
        ready.sort()

    if len(order) != len(nodes):
        placed = set(order)
        remaining = sorted(node for node in nodes if node not in placed)
        issues.append(
            GraphIssue("cycle", ",".join(remaining), f"dependency cycle detected: {remaining}")
        )
        return ()
    return tuple(order)
