# ADR-0012 — Adapter-Only Execution Seam and Deterministic Simulator

- **Status:** Accepted for Phase 2
- **Decision date:** 2026-07-13
- **Review trigger:** First real tool adapter (e.g. Blender), or any requirement for parallel/async execution.

## Problem Statement
Phase 2 requires (a) an execution foundation whose core knows nothing about specific external tools, and (b) a way to execute Task Graphs safely — validating execution flow and detecting failures with **no external side effects** and deterministic traces.

## Requirements Traceability
Phase 2 protocol items 3 ("Execution Simulator") and 4 ("Execution Engine Foundation — execution abstraction via adapters only; core must not know about Blender"); ADR-0005 hexagonal kernel; `PLATFORM-ARCHITECTURE.md` Execution Engine + Tool Adapter Interface responsibilities.

## Alternatives (with evidence grades)
1. **Direct tool calls guarded by a "dry-run" flag** — rejected: couples core to tools and makes "no side effects" a runtime promise instead of a structural guarantee. (Grade B.)
2. **Mock-based simulation inside tests only** — rejected: the protocol requires simulation as a *product capability* (pre-flight validation of plans), not just a test technique. (Grade B.)
3. **Abstract `ExecutionAdapter` (ABC) + `AdapterRegistry` + `ExecutionSimulator` walking the task graph's topological order** — chosen. The only adapter shipped in-core is `SimulatedAdapter`, which is a pure function of its input. (Grade A: property verified by determinism and no-side-effect tests.)

## Trade-offs
The simulator can only prove *flow* consistency (ordering, dependency gating, failure propagation, trace shape), not real-world effects — hence the confidence cap on simulated evidence (see `core.validation.report`). Sequential execution only; parallelism is deferred until a requirement exists.

## Chosen Solution
- `executor.adapters.ExecutionAdapter`: the single seam to external tools; concrete tool adapters live in future integration packages, never in core.
- `executor.simulator.ExecutionSimulator`: pre-flight graph check (rejects cycles/missing deps explicitly), then walks the deterministic topological order, emitting a contract-valid `execution-trace` envelope with logical sequence numbers (no wall clock; `created_at` inherited from the plan). Dependency failures produce `task_skipped`; all failures carry structured `detail`.
- `execution-trace` is an **additive** contract (new envelope, no frozen envelope changed), registered alongside the seven Phase 1 envelopes.

## Failure Modes (+ detection)
`NO_ADAPTER`, `UNSUPPORTED_ACTION`, `SIMULATED_FAILURE`, `MISSING_ACTION` — all surfaced as `action_failed` events with detail objects and validated by the trace lifecycle validator (`core.validation.lifecycle`).

## Validation Plan
Unit tests: success path, contract validity + lifecycle consistency of traces, determinism (identical traces for identical plans), failure propagation and skipping, missing-adapter and cyclic-plan rejection. Integration: full goal→report pipeline. All green (`tests/unit/test_simulator.py`, `tests/integration/test_full_pipeline.py`).
