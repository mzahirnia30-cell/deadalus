# Layered Plan Validation Pipeline (structural → semantic → lifecycle → observed)

| Field | Value |
|---|---|
| Domain | system-design |
| Date | 2026-07-13 |
| Source(s) | JSON Schema Draft 2020-12 spec (json-schema.org, 2020-12); Kahn (1962) topological sorting; hexagonal architecture (Cockburn, primary essay); this repo's ADR-0006/0008/0012 and test suite |
| Confidence | 80% |
| Validation status | validated |
| Related concepts | contracts-first design, DAG scheduling, ports-and-adapters, observed-state validation |

## What it is

Validating machine plans in four independent, composable layers, each answering a
different question with deterministic, sorted issue records:

1. **Structural** — is the envelope well-formed? (JSON Schema, strict unknown-field rejection)
2. **Semantic** — is the plan internally consistent? (referential integrity, duplicate ids, acyclicity via Kahn's algorithm, version policy)
3. **Lifecycle** — are states and event orderings legal over time? (monotonic sequence, dependency ordering, mandatory error detail)
4. **Observed** — did execution actually meet the goal's criteria? (observation-backed report, never executor claims)

## Why / when to use it

When plans are data crossing module or process boundaries and no single validator
can express all the rules: JSON Schema cannot state "every `task_id` reference
resolves" or "the dependency graph is acyclic"; graph analysis cannot state "the
envelope has no unknown fields". Layering keeps each rule set small, pure, and
independently testable, and lets failures state *which layer* rejected the plan.

## When it fails

- Rules duplicated across layers drift apart — each layer must only add checks
  the layer below cannot express.
- If validators share mutable state or use wall-clock time, determinism breaks;
  everything must be a pure function of its input.
- Observed-state validation is only as honest as its observations: simulated
  observations must be labeled and their confidence capped, or they masquerade
  as real evidence.

## Alternatives and trade-offs

| Alternative | Better when | Worse when |
|---|---|---|
| One monolithic validator | Tiny rule set, single owner | Rules grow; failures unattributable; untestable in isolation |
| Schema-only validation | Pure data shape concerns | Any cross-reference or temporal rule exists |
| Validation inside the planner/executor | Prototypes | Validators can't be reused on externally produced plans |

## Examples

This repository: `core.contracts` → `core.validation.semantic` →
`core.validation.lifecycle` → `core.validation.report`, composed end-to-end in
`tests/integration/test_full_pipeline.py` (goal → plan → simulate → report).

## Limitations

Validated only on small plans (≤ 4 tasks) in-process; no performance data at
scale; no adversarial/fuzzed inputs yet; observed layer supports two criterion
kinds so far.

## Validation

`experiments/2026-07-13-plan-validation-pipeline/` — 94/94 tests pass; every
seeded defect class (unknown field, bad version, duplicate id, missing dep,
cycle, dangling reference, lifecycle violation, missing error detail, failed
execution) is detected by exactly the intended layer, deterministically.

## Lessons learned

- Deterministic issue *ordering* matters as much as detection: it makes results
  comparable across runs and testable with plain equality.
- Reserving the observed-state report for real observations (and refusing to
  emit it from static analysis) prevented a subtle contract-semantics lie.
- When the original frozen schemas were recovered mid-work, strict contracts
  made reconciliation mechanical: fixtures + tests immediately showed every
  divergence.
