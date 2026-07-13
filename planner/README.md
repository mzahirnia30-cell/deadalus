# Planner

Owns task decomposition and plan representations. It does not execute side effects.

Scope: the Planner is a **deterministic declarative compiler**. It transforms an explicit `PlanSpecification` plus a `CapabilityRegistry` into contract-valid Plan/Task/Action envelopes and a topological execution order, then validates them. It performs no AI reasoning, natural-language interpretation, or tool execution, and invents no tasks or capabilities. See [ADR-0010](../docs/adr/ADR-0010-deterministic-declarative-planner.md) and the [Planner Core design](../docs/design/PLANNER-CORE.md).

Deferred: natural-language goal parsing, autonomous planning, model routing, and tool execution.
