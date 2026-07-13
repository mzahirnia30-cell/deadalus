# EP-2026-07-13-001 — Productize continuous wall shell in villa/duplex layouts

| Field | Value |
|---|---|
| ID | EP-2026-07-13-001 |
| Date | 2026-07-13 |
| Subsystem(s) | Tool Adapters, Execution, Validation |
| Priority | P0 |
| Engineering cost | M |
| Status | `implemented` — product layouts use shell (2026-07-13 user directive) |
| Decision gate | Pass — helpers + failure evidence exist; measurable corner continuity; benefit ≫ continuing edge-butt cubes |
| Knowledge sources | [wall-continuity-shell](../../knowledge/13-blender-modeling/wall-continuity-shell.md); [why-architecture-keeps-failing](../assessment/2026-07-13-why-architecture-keeps-failing.md); `integrations/blender/wall_continuity.py`; experiments `villa-2story-3bed`, `villa-architect-grade`, `jury-term1*` |
| Explicit engineering directive required before code | **Satisfied** — 2026-07-13 P0 reliability mission |

## Implementation note (2026-07-13)

- Ops: `create_rect_wall_shell`, `create_wall_partition` in translator / adapter / worker / in-memory scene
- Layouts: `precise_villa_steps` / `low_rise_duplex_steps` default `use_wall_shell=True` (legacy cube path behind flag)
- Tests: `tests/unit/test_blender_layouts.py`

## 1. Problem Statement

Product villa layouts (`integrations/blender/layouts.py`) still compose perimeter walls as independent `create_cube` boxes. Experiments proved edge-only butts yield `visual_risk: true` (zero Y overlap) and hairline seams while inventory QA stays green. Continuous shell exists only in one-off experiment scripts — not in GoalExecution layout composers.

## 2. Evidence

- Assessment: `docs/assessment/2026-07-13-why-architecture-keeps-failing.md` — `inspect_gaps.json` corners SW/SE/NW/NE L0+L1: overlap_y ≈ 0, `visual_risk=true`.
- Knowledge: `knowledge/13-blender-modeling/wall-continuity-shell.md` (experimented) documents `build_rect_wall_shell` and that butt cubes fail architect eye.
- Code: `wall_continuity.build_rect_wall_shell` used in `experiments/villa-architect-grade-2026-07-13/`, `jury-term1-*`, `phase6-lowrise-duplex-*`; **not** referenced from `layouts.py` (still `create_cube` wall composition).
- Skills already forbid edge-butt as “joined”: `design-architect-visual-qa`, `design-villa-to-lowrise-plans`, `design-daedalus-blender-adapter`.

## 3. Expected Impact

| Dimension | Expected change | How measured |
|---|---|---|
| Reliability | Exterior corners continuous | Corner probe gap ≤ 5 mm; `visual_risk=false` |
| Maintainability | One perimeter path for villa/duplex | Layout composers call shell op once per story |
| Developer productivity | Stop re-copying shell into each experiment | GoalExecution villa/duplex uses shared composer |
| Performance | Negligible (one boolean vs four cubes) | Worker timing smoke only |

## 4. Risk

| Level | Medium |
|---|---|
| Regression risks | Boolean Exact failures; coplanar slab/shell black bands; stair clearance if shell thickness wrong; existing cube-based fixtures break |
| Mitigations | Keep cube path behind flag for unit tests; port proven grade13/architect-grade recipes; corner probes mandatory; coplanar slab inset rule from jury W3/W4 |

## 5. Dependencies

- `integrations/blender/wall_continuity.py` (exists)
- ADR-0018 / ADR-0020 adapter ops pattern
- Knowledge wall-continuity-shell + wall-junctions
- EP-002 / EP-003 for fail-closed QA (shell alone ≠ PASS — already documented)

## 6. Required Changes

1. Add GoalExecution / layout action (or internal composer helper) that builds story exterior via `build_rect_wall_shell` + `build_partition` with `end_overlap`.
2. Switch `precise_villa` / duplex composers in `layouts.py` (and related) off perimeter cube loops.
3. Extend adapter SUPPORTED map + skill notes only as needed (no unrelated redesign).
4. Do **not** auto-claim jury soul PASS from shell alone.

## 7. Validation Plan

| Layer | What to run / assert |
|---|---|
| Unit | Shell name present; scale `(1,1,1)`; corner probe helper |
| Integration | GoalExecution villa plan builds without `create_cube` perimeter walls |
| Runtime / Blender | Re-run architect-grade / grade13 recipe via product path |
| Regression | Existing cube unit fixtures still pass with flag |
| Acceptance | Corner close-up PNG: no hairline seam; gap ≤ 5 mm; human Read of exterior corners |

## 8. Engineering Cost

**M** — touch layouts + adapter mapping + 1–2 experiment rewires; boolean edge cases need care.

## 9. Priority

**P0** — root cause of false “joined walls” and semester-1 architecture failure class.

## Out of scope

Full freeform footprints, waterproofing detailing, mid/high-rise shells, Burj.

## Implementation gate

Do **not** implement from this document alone. Requires explicit future engineering directive plus normal ADR / test / honesty gates.
