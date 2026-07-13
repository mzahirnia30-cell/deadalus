# Semantic, Lifecycle, and Observed-State Validation

Deterministic, model-free modules that turn well-formed contract envelopes into
*consistency guarantees*, plus the supporting structured-goal intake and logging.
No natural language, no external tool execution, no memory, no model routing.

## Architecture

New packages, all depending only inward on `core.contracts`:

| Module | Responsibility |
|---|---|
| `core.versioning.compatibility` | Contract version policy (SemVer; exact allow-list, optional major line). |
| `core.graph.task_graph` | Pure DAG over `tasks[].depends_on`: duplicate ids, missing deps, cycles, deterministic topological order. |
| `core.validation.semantic` | Semantic layer over the structural validator: version, graph, and Goal/Task/Action cross-references → `SemanticValidationResult`. |
| `core.validation.lifecycle` | Phase 2: pre-execution state/temporal rules and execution-trace lifecycle rules (monotonic seq, bracketing, dependency ordering, mandatory error detail, final-state consistency). |
| `core.validation.report` | Phase 2: observed-state `validation-report` + `observation` envelopes from a trace (ADR-0004), with an honest confidence estimate. |
| `core.observability` | Canonical JSON logging with bound `run_id`/`correlation_id`; validation history; decision records. |
| `planner.goal_parser` | Structured-only Goal intake; rejects free-form text. |

The Task Graph is planner-agnostic (the planner is never imported), preserving
the dependency rules in `../architecture/DEPENDENCY-RULES.md`.

## Layered answers to "is it valid?"

1. **Structural** (`core.contracts`): is the envelope well-formed? (schema, unknown fields, version pattern)
2. **Semantic** (`core.validation.semantic`): is the plan internally consistent? (references, duplicates, acyclicity, version policy)
3. **Lifecycle** (`core.validation.lifecycle`): are states and event orderings legal over time?
4. **Observed** (`core.validation.report`): did execution actually satisfy the goal's criteria, with what evidence, at what confidence?

Every layer reports *what failed, where, and why* as deterministic, sorted issue
records; expected failures are values, not exceptions.

## Detections

`schema` (structural), `unsupported_version`, `duplicate_task_id`,
`missing_dependency`, `cycle`, `duplicate_action_id`, `dangling_action_task`,
`dangling_task_action`, `goal_id_mismatch`, `invalid_initial_state`,
`temporal_inconsistency`, `non_monotonic_seq`, `lifecycle_order`,
`missing_error_detail`, `final_state_mismatch`, `dependency_violation`.

## Risks & trade-offs

- Semantic rules could duplicate schema rules → the layer only adds checks JSON
  Schema cannot express (referential integrity, acyclicity, temporal order).
- Error ordering could be non-deterministic → issues are de-duplicated and sorted
  by `(code, location, message)`; covered by determinism tests.
- Graph checks could couple to planning → the graph is pure and planner-free.
- Simulated observations could be mistaken for real evidence → observation
  provenance names the simulator and confidence is capped (see ADR-0012).

## Validation strategy

Unit tests per module; negative fixtures (`plan.cycle`, `plan.missing-dep`,
`plan.dangling-action`); determinism/regression tests; end-to-end integration
tests. Commit gate: `ruff`, `mypy --strict`, `pytest` must all pass. See
[ADR-0008](../adr/ADR-0008-semantic-validation-layer.md),
[ADR-0009](../adr/ADR-0009-contract-compatibility-policy.md), and
[ADR-0012](../adr/ADR-0012-adapter-only-execution-and-simulator.md).
