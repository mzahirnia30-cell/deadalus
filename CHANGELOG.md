# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Phase 4 runtime platform (ADR-0016): `runtime/` engine, observation, validation
  (`object_exists`), metrics; `integrations/blender/` translator + in-memory/subprocess
  adapter; architecture docs and integration tests (no Blender required for CI).
- Equivalence review outcomes: ADR-0014 (`created_at` validation profile), installable packaging (`setuptools`, dependency upper bounds), LICENSE/SECURITY, GitHub Actions CI, quality gate scripts (schema/docs/architecture/traceability), selective restore of risks/requirements/roadmap (EQ-13/14/15).
- Phase 3 cognitive foundation (ADR-0015): eleven independent kernels under `cognition/` with nine additive contract envelopes, unit + integration tests, `docs/architecture/COGNITIVE-FOUNDATION.md`.
- Phase 1 executable foundation (deterministic, model-free): seven versioned JSON Schema contracts (`core.contracts`) with structural validation, canonical serialization, and explicit error reporting; contract compatibility checker (`core.versioning`); pure task-graph DAG analyzer (`core.graph`); semantic plan validation (`core.validation.semantic`); structured JSON logging and validation history (`core.observability`); structured-only goal parser (`planner.goal_parser`); deterministic declarative Planner Core (`planner.core`) compiling a `PlanSpecification` + `CapabilityRegistry` into contract-valid Plan/Task/Action envelopes with a topological execution order (ADR-0006, ADR-0008, ADR-0009, ADR-0010).
- Phase 2 autonomous planning foundation: lifecycle/temporal/error-state semantic validation (`core.validation.lifecycle`); versioned capability registry with risk levels and contracts (ADR-0011); adapter-only execution seam and deterministic side-effect-free execution simulator (`executor`, ADR-0012); observed-state validation-report builder (`core.validation.report`, ADR-0004); uncertainty engine with confidence, evidence grades, unknown factors, risk, learning zones, and mandatory validation plans (`uncertainty`, ADR-0013).
- Governance canon persisted at `docs/governance/DAEDALUS-GOVERNANCE.md`; Step 0 assessment at `docs/assessment/2026-07-13-phase1-2-assessment.md`; ADR index and architecture documentation.
- Unit, integration, negative, and determinism test suites; `ruff` + `mypy --strict` + `pytest` commit gate.