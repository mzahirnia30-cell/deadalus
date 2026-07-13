# ADR-0008 — Deterministic Semantic Validation Layer

- **Status:** Accepted for Phase 2 (Executable Foundation increment)
- **Decision date:** 2026-07-12 (adopted into this repository 2026-07-13)
- **Review trigger:** Any change to the frozen contract envelopes, or introduction of the Model Adapter / real execution.

## Problem Statement
Structural JSON Schema validation (ADR-0006, `core.contracts.validation`) proves each envelope is *well-formed* but cannot prove a Plan is *internally consistent*: that task ids are unique, dependencies resolve, the graph is acyclic, and Goal/Task/Action cross-references agree.

## Context and Requirements
Traces to the Phase 1/2 execution protocol requirements (2026-07-13, `docs/assessment/2026-07-13-phase1-2-assessment.md`): enforce supported contract versions, validate Plan cross-references, reject duplicate ids, detect missing dependencies and DAG cycles, and aggregate failures into stable, deterministic records while preserving strict unknown-field behavior. Realises the **Validator** and **Task Graph** responsibilities in `docs/architecture/INTERFACE-CONTRACTS.md` and `docs/architecture/PLATFORM-ARCHITECTURE.md`. Planning remains deterministic and model-free; natural language, tool execution, memory, and the Model Router stay deferred.

## Alternatives
1. **Extend the JSON schemas** to express cross-references — rejected: JSON Schema cannot express referential integrity across arrays, and the envelopes are frozen.
2. **Emit a `validation-report` contract** from semantic validation — rejected: that envelope models *observed-state* validation (ADR-0004) and requires ≥1 observation and per-`criterion_id` checks; pre-execution static analysis has neither. Reusing it would misrepresent the contract.
3. **A dedicated semantic layer returning a typed result** — chosen.

## Trade-offs
A separate layer risks duplicating a few rules the schema already enforces and adds a module to maintain. In exchange we get referential and acyclicity guarantees the schema cannot provide, an explicit `SemanticValidationResult` (no hidden exceptions), and deterministic, comparable output. Semantic validators are kept thin and compose the Task Graph rather than re-implementing it.

## Chosen Solution
Add `core.validation.semantic.PlanSemanticValidator`, composing `ContractValidator` (structural), `core.versioning.compatibility` (version policy), and `core.graph.task_graph` (ids/deps/acyclicity). It returns `SemanticValidationResult(ok, issues)` with issues sorted by `(code, location, message)` for determinism. It does **not** emit a wire contract; `validation-report` remains reserved for observed-state validation.

## Risks and Mitigations
- *Semantic/schema rule duplication* → semantic layer only adds checks the schema cannot express.
- *Non-deterministic error ordering* → issues de-duplicated and sorted by a stable key; covered by a determinism test.
- *Graph validation coupling to planner behavior* → the Task Graph module is pure and planner-agnostic; the planner is not imported.
- *Minor-version compatibility underspecified* → delegated to ADR-0009.

## Validation Strategy
Unit tests per detector, negative fixtures (`plan.cycle`, `plan.missing-dep`, `plan.dangling-action`), a regression/determinism test, and an end-to-end integration test (structured goal → semantic validation → explicit result). Gate: `ruff`, `mypy`, `pytest` all green.

## Consequences
A stable seam exists for future semantic rules without touching the frozen envelopes; lifecycle/temporal rules landed there as `core.validation.lifecycle` (Phase 2).

## Related Documents
[Semantic validation guide](../validation/SEMANTIC-VALIDATION.md) · [ADR-0004 Observed-state validation](ADR-0004-observed-state-validation.md) · [ADR-0006 Versioned JSON contracts](ADR-0006-versioned-json-contracts.md) · [ADR-0009 Contract compatibility policy](ADR-0009-contract-compatibility-policy.md) · [Interface contracts](../architecture/INTERFACE-CONTRACTS.md) · [Platform architecture](../architecture/PLATFORM-ARCHITECTURE.md)
