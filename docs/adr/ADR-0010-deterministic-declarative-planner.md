# ADR-0010 — Deterministic Declarative Planner

- **Status:** Accepted for Phase 2 (Executable Foundation increment)
- **Decision date:** 2026-07-12 (adopted into this repository 2026-07-13)
- **Review trigger:** Introduction of the Model Adapter, natural-language goal parsing, autonomous planning, or real execution.

## Problem Statement
The Planner port must "validate a Goal and produce a deterministic, acyclic Plan within known capabilities" (`docs/architecture/INTERFACE-CONTRACTS.md`) with no side effects. But the `goal` envelope carries only `objective`, `constraints`, and `success_criteria` — no task list — and reasoning / natural language are deferred. A deterministic planner therefore cannot derive tasks from prose without inventing intent.

## Decision
Implement the Planner Core as a **deterministic declarative compiler**. It transforms an explicit, caller-authored `PlanSpecification` (declarative tasks with explicit dependencies and capability-bound actions) plus a `CapabilityRegistry` into contract-valid Plan/Task/Action envelopes, computes a topological execution order, and validates the result via the semantic layer. It may resolve explicit dependencies, validate capability references, detect cycles and missing references, order tasks, and emit structured findings. It must not invent tasks or capabilities, guess intent, parse free-form text, or execute tools.

## Requirements Traceability
`INTERFACE-CONTRACTS.md` Planner port ("deterministic, acyclic Plan; no side effects"); `PLATFORM-ARCHITECTURE.md` ("Planner: transform Goal into deterministic Plan"); protocol requirement "NO natural-language interpretation, NO guessing missing information".

## Alternatives
1. **Derive tasks from `goal.objective`** — rejected: requires reasoning/NL, which are deferred, and would invent intent.
2. **Fixed cube template** — rejected as the general mechanism: hardcodes one capability and does not generalise.
3. **Add a task list to the frozen `goal` contract** — rejected here: a controlled schema change; not requested. Available later via ADR + version bump.
4. **Declarative `PlanSpecification` + `CapabilityRegistry` as internal planner inputs** — chosen: no contract change, invents nothing, fully deterministic.

## Trade-offs
The caller must author the declarative specification, so the planner adds no autonomy yet. In exchange, the transformation is fully deterministic, auditable, and testable, and the frozen envelopes are untouched. When reasoning is later introduced behind the Model Adapter, it can *produce* a `PlanSpecification` that this compiler continues to validate — a stable seam.

## Outputs vs the frozen Plan schema
`plan` (`additionalProperties: false`) cannot store risk analysis, validation plan, expected outputs, or execution order. These are surfaced as **computed views**, not stored fields: execution order is the topological order; the pre-execution "validation report" is a `SemanticValidationResult` (not the observed-state `validation-report`, ADR-0004/ADR-0008). No schema change.

## Consequences
`PlannerCore.compile()` returns an explicit `PlanResult(ok, plan, execution_order, validation)`; `plan` is populated only when valid. Failures (unknown capability, cycle, missing reference, cross-reference mismatch) are reported as structured issues, never raised as surprises.

## Validation Strategy
Unit tests: valid compile, contract-valid output, unknown-capability rejection, cycle rejection, deterministic ordering. Integration test: declarative specification → compiled, contract-valid Plan. Gate: `ruff`, `mypy`, `pytest` green.

## Related Documents
[Planner Core design](../design/PLANNER-CORE.md) · [Interface contracts](../architecture/INTERFACE-CONTRACTS.md) · [Platform architecture](../architecture/PLATFORM-ARCHITECTURE.md) · [ADR-0008 Semantic validation layer](ADR-0008-semantic-validation-layer.md)
