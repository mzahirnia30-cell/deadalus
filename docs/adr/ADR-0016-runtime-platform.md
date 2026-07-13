# ADR-0016 — Runtime Platform and Blender Process Boundary

- **Status:** Accepted for Phase 4
- **Decision date:** 2026-07-13

## Problem Statement

Phases 1–3 provide planning, simulation, and cognition, but no production
execution path that can drive an external tool (Blender) while keeping core
tool-agnostic. ADR-0002/0003 remain proposed; Phase 4 must realize them without
embedding Blender in `core`.

## Decision

1. **`runtime/` package** — tool-agnostic Runtime Engine, Observation Layer,
   Runtime Validator (including `object_exists`), and Runtime Metrics.
2. **`integrations/blender/` package** — Scene Translator, in-memory scene model,
   BlenderAdapter (`in_memory` default; optional `subprocess` per ADR-0002), and
   a trusted worker script. Registered only at composition roots.
3. **Import boundaries** — `core` / `planner` / `executor` / `uncertainty` /
   `cognition` / `runtime` must not import `integrations`. `runtime` must not
   import `cognition`. Validated by `scripts/validate_architecture.py`.
4. **Tests without Blender** — default adapter mode is `in_memory` so CI gates
   pass without a Blender install. Subprocess mode is explicit and opt-in via
   `DAEDALUS_BLENDER` / constructor argument.

## Alternatives

1. **Put Blender calls in `executor/`** — rejected: violates no-Blender-in-core.
2. **Require Blender for all tests** — rejected: blocks CI and local gates.
3. **Generate Python scripts for Blender** — rejected by ADR-0003 (declarative ops).

## Validation Strategy

Unit tests for translator, in-memory adapter, runtime engine, observation,
validation (`object_exists`), metrics; integration test
Goal → Plan → Runtime → Observation → Validation. Full quality gates green.

## Related Documents

[ADR-0002](ADR-0002-blender-process-boundary.md) ·
[ADR-0003](ADR-0003-declarative-scene-plan.md) ·
[ADR-0012](ADR-0012-adapter-only-execution-and-simulator.md) ·
[Runtime Platform](../architecture/RUNTIME-PLATFORM.md)
