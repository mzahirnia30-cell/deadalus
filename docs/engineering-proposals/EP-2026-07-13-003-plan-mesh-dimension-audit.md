# EP-2026-07-13-003 — Plan↔mesh dimension audit (±1 cm) as observed gate

| Field | Value |
|---|---|
| ID | EP-2026-07-13-003 |
| Date | 2026-07-13 |
| Subsystem(s) | Validation, Contracts, Tool Adapters |
| Priority | P0 |
| Engineering cost | S–M |
| Status | `implemented` — audit helpers + villa QA gate (2026-07-13 user directive) |
| Decision gate | Pass — measured plan/mesh drift caused “toy” proportions while scale bake looked fine |
| Knowledge sources | [why-architecture-keeps-failing](../assessment/2026-07-13-why-architecture-keeps-failing.md); [from-code-to-3d](../../knowledge/18-mabahhes-melli/from-code-to-3d-zero-to-100.md) Level 60; architect visual QA skill (plan–mesh ±1 cm) |
| Explicit engineering directive required before code | **Satisfied** — 2026-07-13 P0 reliability mission |

## Implementation note (2026-07-13)

- Module: `integrations/blender/dimension_audit.py` (`audit_footprint`, declared `slab_inset_m`, `dimension_audit.json`)
- Villa QA host writes `dimension_audit.json` and fails geometric gate on undeclared drift
- Tests: `tests/unit/test_dimension_audit.py` (2 cm drift FAIL; declared inset PASS)

## 1. Problem Statement

Object scale bake `(1,1,1)` was treated as “scale OK” while slabs were intentionally undersized (e.g. 9.96×7.96 vs plan 10×8) and stair origins drifted between `plan.json` and mesh. Plan is not yet a hard contract with world AABB.

## 2. Evidence

- Assessment §2: `L0_FloorSlab` dx/dy **9.96 × 7.96** vs plan **10 × 8**; stair plan origin X **3.95** vs mesh tread center ≈ **4.20**.
- Skill `design-architect-visual-qa`: mandatory plan–mesh dimension audit ±1 cm.
- Code→3D ladder Level 60: “Geometry exists; dimensions ±1 cm vs plan” (`from-code-to-3d-zero-to-100.md`).
- Crash graduation J2/plan audit criteria in `docs/assessment/2026-07-13-architecture-crash-graduation.md`.

## 3. Expected Impact

| Dimension | Expected change | How measured |
|---|---|---|
| Reliability | Plan JSON matches built envelope | Max abs delta ≤ 0.01 m on audited dims |
| Maintainability | Stop silent slab insets | Insets must be declared in plan or fail |
| Contracts | `plan.json` becomes observed contract | Schema field + audit report |

## 4. Risk

| Level | Low–Medium |
|---|---|
| Regression risks | Experiments with deliberate insets fail until plans updated |
| Mitigations | Allow explicit `tolerance_m` / declared `slab_inset` in plan; default 0.01 m |

## 5. Dependencies

- Plan schema / GoalExecution plan artifacts
- `wall_continuity` AABB helpers (already in module)
- EP-002 for fail-closed reporting

## 6. Required Changes

1. Emit/consume audited dimensions from `plan.json` (footprint, rooms, stair origin).
2. Headless probe: world AABB vs plan ±1 cm; write `dimension_audit.json`.
3. Fail observed validation when undeclared delta > tolerance.
4. Remove silent magic insets from generators or encode them in the plan.

## 7. Validation Plan

| Layer | What to run / assert |
|---|---|
| Unit | Delta math on synthetic AABBs |
| Integration | Seeded 2 cm drift → FAIL |
| Runtime | Architect-grade villa footprint ±0 |
| Regression | Documented inset fixtures with declared inset → PASS |
| Acceptance | No floating dark gap at floor/wall from undeclared slab shrink |

## 8. Engineering Cost

**S–M** — mostly probes + plan fields + fixture cleanup.

## 9. Priority

**P0** — dimension hygiene is independent of shell continuity and equally responsible for false scale confidence.

## Out of scope

Full BIM IFC export; jurisdictional setback legal checks.

## Implementation gate

Do **not** implement from this document alone. Requires explicit future engineering directive plus normal ADR / test / honesty gates.
