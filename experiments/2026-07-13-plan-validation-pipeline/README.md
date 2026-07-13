# Experiment: Layered plan validation pipeline detects all seeded defect classes deterministically

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Knowledge entry | [../../knowledge/01-system-design/layered-plan-validation-pipeline.md](../../knowledge/01-system-design/layered-plan-validation-pipeline.md) |
| Status | complete |

## Hypothesis

A four-layer validation pipeline (structural → semantic → lifecycle → observed)
detects 100% of nine seeded defect classes, attributes each to the intended
layer, and produces byte-identical issue lists across repeated runs.

## Environment

Windows 10 (build 28000), Python 3.12.3, jsonschema 4.26.0, pytest 9.1.1,
mypy (strict) clean, ruff clean. Plans of 1–4 tasks; all execution simulated
in-process (no external tools).

## Method

Negative fixtures and mutation tests seed one defect each: unknown field,
unsupported schema version, duplicate task id, missing dependency, dependency
cycle, dangling action↔task reference, invalid initial state, non-monotonic /
out-of-order lifecycle events, missing error detail, failed execution.
Determinism is asserted by comparing repeated validator/simulator outputs with
`==`. Run: `python -m pytest -q`.

## Baseline measurement (BEFORE)

No pipeline existed (documentation-only repository); detection rate for all
defect classes: 0/9. (Not a performance claim; a capability claim.)

## Result measurement (AFTER)

```
python -m pytest -q   → 94 passed in 0.29s
python -m ruff check . → All checks passed!
python -m mypy         → Success: no issues found in 28 source files
```

Detection: 9/9 seeded defect classes detected, each by the intended layer
(structural: 2, semantic: 4, lifecycle: 4 rule families, observed: failure and
unknown-criterion cases). Determinism assertions passed for the semantic
validator, task graph, planner, and simulator.

## Analysis

Hypothesis **confirmed** for the tested scale. The layer attribution held: no
defect was caught only by a later layer than designed.

## Limitations

Small plans only; no fuzzing; no concurrency; simulated execution only — the
pipeline has never seen a real tool adapter's outputs. Detection completeness is
relative to the nine seeded classes, not all possible defects.

## Lessons

Knowledge entry confidence set to 80% (validated in-process; unproven at scale
and against real adapters). Next evidence step: run the same criteria against a
real Blender adapter trace and compare with simulation.
