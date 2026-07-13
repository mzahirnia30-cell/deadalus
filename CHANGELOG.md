# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Engineering Decision Log (`docs/engineering-memory/DECISION-LOG.md`): ED-2026-07-13-001
  confirms Academy M01+M02 Gates READY with 18/18 lab re-run; ED-2026-07-13-002
  classifies execution>docs under Freeze Order (no new constitution). Module 03 STOP.
- Visual QA recovery (ADR-0022): bake `create_cube` scale; omit fake stair
  stringers; clean Stage 2 duplex
  `experiments/roadmap-clean-duplex-stair-2026-07-13/`.
- Stair orientation fix (ADR-0021): centered part origins, thin stringer skirts,
  مبحث ۴ going/2R+G sizing; experiment `stair-plan-corrected-2026-07-13`;
  domain `knowledge/15-building-elements-details/` (عناصر و جزئیات map).
- Door/window/stair assemblies (ADR-0020): `create_door_assembly`,
  `create_window_assembly`, `create_stair_flight` in `worker_assemblies.py`;
  experiments `creative-doors-windows-2026-07-13`, `stair-plan-2026-07-13`;
  stair curriculum under `knowledge/14-stair-design/`.
- Curriculum Stage 1–2 precise layouts: villa + low-rise duplex GoalExecution
  (named rooms/walls/openings/materials), layout composers in
  `integrations/blender/layouts.py`, additive `assign_material` (ADR-0019),
  evidence under `experiments/roadmap-execution-villa-2026-07-13/`.
- Phase 5 architectural learning: knowledge entries under `knowledge/04-architecture/`,
  Experience→Reflection→Research→KnowledgeProposal→Improve cycle experiment, and
  additive Blender ops `create_street` / `carve_opening` (ADR-0018).
- Phase 5.1 Goal Execution Engine (ADR-0017): `orchestrator/` session, task state
  machine, progress tracking, retry policy, checkpoint/resume; Blender adapter
  session `.blend` persistence for multi-action subprocess scenes.
- Phase 4 runtime platform (ADR-0016): `runtime/` engine, observation, validation
  (`object_exists`), metrics; `integrations/blender/` translator + in-memory/subprocess
  adapter; architecture docs and integration tests (no Blender required for CI).
- Equivalence review outcomes: ADR-0014 (`created_at` validation profile), installable packaging (`setuptools`, dependency upper bounds), LICENSE/SECURITY, GitHub Actions CI, quality gate scripts (schema/docs/architecture/traceability), selective restore of risks/requirements/roadmap (EQ-13/14/15).
- Phase 3 cognitive foundation (ADR-0015): eleven independent kernels under `cognition/` with nine additive contract envelopes, unit + integration tests, `docs/architecture/COGNITIVE-FOUNDATION.md`.
- Phase 1 executable foundation (deterministic, model-free): seven versioned JSON Schema contracts (`core.contracts`) with structural validation, canonical serialization, and explicit error reporting; contract compatibility checker (`core.versioning`); pure task-graph DAG analyzer (`core.graph`); semantic plan validation (`core.validation.semantic`); structured JSON logging and validation history (`core.observability`); structured-only goal parser (`planner.goal_parser`); deterministic declarative Planner Core (`planner.core`) compiling a `PlanSpecification` + `CapabilityRegistry` into contract-valid Plan/Task/Action envelopes with a topological execution order (ADR-0006, ADR-0008, ADR-0009, ADR-0010).
- Phase 2 autonomous planning foundation: lifecycle/temporal/error-state semantic validation (`core.validation.lifecycle`); versioned capability registry with risk levels and contracts (ADR-0011); adapter-only execution seam and deterministic side-effect-free execution simulator (`executor`, ADR-0012); observed-state validation-report builder (`core.validation.report`, ADR-0004); uncertainty engine with confidence, evidence grades, unknown factors, risk, learning zones, and mandatory validation plans (`uncertainty`, ADR-0013).
- Governance canon persisted at `docs/governance/DAEDALUS-GOVERNANCE.md`; Step 0 assessment at `docs/assessment/2026-07-13-phase1-2-assessment.md`; ADR index and architecture documentation.
- Unit, integration, negative, and determinism test suites; `ruff` + `mypy --strict` + `pytest` commit gate.