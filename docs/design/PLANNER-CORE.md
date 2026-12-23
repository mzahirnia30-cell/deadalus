# Planner Core

A deterministic declarative compiler. See
[ADR-0010](../adr/ADR-0010-deterministic-declarative-planner.md).

## Purpose
Transform a validated, explicit plan specification into contract-valid
Plan/Task/Action envelopes and a deterministic execution order, then validate the
result — with no reasoning, no natural language, and no execution.

## Responsibilities
- Assemble `Plan`, `Task`, and `Action` envelopes from a `PlanSpecification`.
- Validate capability references against a `CapabilityRegistry`.
- Compose the semantic validator (versions, task-graph acyclicity, cross-references).
- Produce a topological execution order.
- Emit an explicit `PlanResult` with structured findings.

It must **not**: invent tasks or capabilities, guess intent, parse free-form
text, or execute tools.

## Interfaces
```python
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.specification import ActionSpec, PlanSpecification, TaskSpec

registry = CapabilityRegistry([Capability("blender.scene", frozenset({"create_cube"}))])
spec = PlanSpecification(
    goal_id="goal-001",
    run_id="run-001",
    correlation_id="corr-001",
    created_at="2026-07-11T12:00:00Z",
    tasks=(
        TaskSpec(
            "task-001",
            "tool_action",
            actions=(
                ActionSpec(
                    "blender.scene",
                    "create_cube",
                    "https://daedalus.local/blender/create-cube/0.1.0",
                    {"name": "DAEDALUS_Cube"},
                    60000,
                    id="action-001",
                ),
            ),
        ),
    ),
)
result = PlannerCore(registry).compile(spec)  # -> PlanResult(ok, plan, execution_order, validation)
```

## Inputs / Outputs
- **Inputs:** `PlanSpecification` (declarative tasks + dependencies + actions), `CapabilityRegistry`, optional structured `goal` for `goal_id` linkage.
- **Outputs:** contract-valid `Plan` (only when valid), `execution_order` (topological, computed view), `SemanticValidationResult`.

## Sequence
```mermaid
sequenceDiagram
    participant C as Caller
    participant P as PlannerCore
    participant CR as CapabilityRegistry
    participant SV as PlanSemanticValidator
    participant TG as TaskGraph
    C->>P: compile(specification, goal)
    P->>P: assemble Plan/Task/Action envelopes
    P->>CR: supports(capability_id, action_type)
    P->>SV: validate_plan(plan, goal)
    P->>TG: analyze_tasks(tasks) -> execution order
    P-->>C: PlanResult(ok, plan, execution_order, validation)
```

## Dependencies
`core.validation.semantic`, `core.graph.task_graph`; no external services.

## Failure modes
`unknown_capability`, `cycle`, `missing_dependency`, `dangling_action_task`,
`dangling_task_action`, `goal_id_mismatch`, `schema`, `unsupported_version` —
all reported in `PlanResult.validation.issues`; `plan` is `None` on failure.

## Future evolution
When the Model Adapter and reasoning arrive, they may *produce* a
`PlanSpecification`; this compiler keeps validating it unchanged. Natural-language
goal parsing, autonomous planning, and execution remain deferred.

## Validation strategy
Unit + integration + negative + determinism tests; commit gate of `ruff`,
`mypy`, `pytest`.
