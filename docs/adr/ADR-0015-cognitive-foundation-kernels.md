# ADR-0015 — Cognitive Foundation Kernels

- **Status:** Accepted for Phase 3
- **Decision date:** 2026-07-13
- **Review trigger:** Introduction of external persistence, LLM reasoning, or autonomous architecture modification.

## Problem Statement

Phases 1–2 provide deterministic planning, validation, and simulation, but execution
results are ephemeral. The Master Constitution mandates that DAEDALUS transform
execution into engineering experience through independent cognitive kernels.

## Decision

Implement Phase 3 as eleven independent kernels under `cognition/`, each with:

- A versioned interface (`cognition.interfaces`, v0.1.0)
- Additive JSON Schema envelopes (nine new contracts, frozen Phase 1/2 untouched)
- Append-only or explicit-result semantics
- Unit and integration tests
- No direct imports between kernel implementations

Kernels: Experience, Reflection, Meta-Cognition, Learning Manager, Knowledge
Consolidation, Confidence Calibration, Growth State Manager, Engineering Metrics,
Engineering Memory, Improvement Proposals, Research Engine.

Orchestration occurs only at the composition root (integration tests / future runtime),
passing contract envelopes between kernels.

## Alternatives

1. **Extend Phase 2 modules in-place** — rejected: violates kernel independence.
2. **Single monolithic cognitive service** — rejected: not replaceable per Design-for-Replacement.
3. **LLM-based reflection** — rejected: non-deterministic; deferred indefinitely.

## Validation Strategy

Per-kernel unit tests, `test_cognitive_loop` integration test, schema validation gate,
architecture import gate. All commits pass full quality gates.

## Related Documents

[Master Constitution](../governance/DAEDALUS-MASTER-CONSTITUTION.md) ·
[ADR-0013 Uncertainty engine](ADR-0013-uncertainty-engine-and-learning-zones.md) ·
[ADR-0014 created_at profile](ADR-0014-created-at-validation-profile.md)
