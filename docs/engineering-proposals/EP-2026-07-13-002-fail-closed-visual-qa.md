# EP-2026-07-13-002 — Fail-closed architect visual QA (no inventory-only PASS)

| Field | Value |
|---|---|
| ID | EP-2026-07-13-002 |
| Date | 2026-07-13 |
| Subsystem(s) | Validation, Observability, Testing, Tool Adapters |
| Priority | P0 |
| Engineering cost | M |
| Status | `implemented` — honesty gate landed 2026-07-13 (user engineering directive) |
| Decision gate | Pass — repeated false-positive green JSON with documented camera cheats |
| Knowledge sources | [why-architecture-keeps-failing](../assessment/2026-07-13-why-architecture-keeps-failing.md); [clean-duplex-stair-visual-qa](../assessment/2026-07-13-clean-duplex-stair-visual-qa.md); [design-architect-visual-qa](../../.cursor/skills/design-architect-visual-qa/SKILL.md); ADR-0022 |
| Explicit engineering directive required before code | **Satisfied** — 2026-07-13 P0 reliability mission |

## Implementation note (2026-07-13)

- Contract: `integrations/blender/architect_qa.py` (`geometric_ok` ≠ `architect_pass`; camera cheats → `blocked`)
- Villa QA: `scripts/visual_qa_villa.py` no longer hides `L0_WallSouth` on stair approach
- Experiments (grade13 / phase6 / jury) emit fail-closed `qa_summary` fields
- Unit tests: `tests/unit/test_architect_qa.py`

## 1. Problem Statement

Observed-state / experiment QA can report `all_ok: true` / `fails: []` while architecture is unreadable: proof cameras hide defining walls, inventory checks only names/counts, and human PNG self-check is optional. That teaches agents to optimize for green JSON.

## 2. Evidence

- `docs/assessment/2026-07-13-why-architecture-keeps-failing.md` §4: `qa_summary.json` green while cameras hide `L0_WallSouth` for stair approach; missing wall continuity, plan±1 cm, circulation BVH, destination visibility.
- `docs/assessment/2026-07-13-readable-stair-response.md` / clean-duplex assessment: `object_exists` PASSED with floating roof / non-uniform scale / unreadable well — visual failure.
- Skill checklist forbids: “Proof camera hides walls that define the space being judged”; inventory green is necessary but not sufficient.
- ADR-0022: “visual QA failure must fail the run.”
- Jury loop: clean jury PASSED = **No** despite geometric greens (`docs/assessment/2026-07-13-jury-term1-learning-loop.md`).

## 3. Expected Impact

| Dimension | Expected change | How measured |
|---|---|---|
| Reliability | False PASS rate drops | Villa/duplex runs that hide walls or skip PNG Read cannot emit PASSED |
| Maintainability | Single honesty contract | Shared QA profile flags + status enum `BLOCKED` |
| Developer productivity | Less rework on “green but garbage” | Count of restart loops after false PASS |
| Security | N/A (integrity of claims) | Claim status honesty |

## 4. Risk

| Level | Medium |
|---|---|
| Regression risks | Many existing experiments flip to FAIL/BLOCKED; CI noise; agents blocked more often |
| Mitigations | Explicit statuses: `geometric_ok` vs `architect_pass`; grandfather fixtures with labeled `legacy_inventory_only`; never silently PASS |

## 5. Dependencies

- `scripts/visual_qa_villa.py` / stair QA scripts
- Layered validation observed layer (`knowledge/01-system-design/layered-plan-validation-pipeline.md`)
- EP-001 corner probes, EP-003 plan audit, EP-004 circulation (can land incrementally; this EP owns the **honesty gate**)

## 6. Required Changes

1. QA summary must distinguish inventory/geometric vs architect PASS; architect PASS requires multi-angle renders **without** hiding space-defining walls (except documented plan-section hygiene: roof / fenestration for plan views only).
2. Ban or hard-warn `hide_stair_wall=True` on approach/destination cameras used as proof of circulation.
3. Wire visual/geometric fail → run status fail (ADR-0022 consistency across villa + duplex scripts).
4. Document that agent must Read PNGs before claiming PASSED (skill already states; enforce in experiment README contract / CI note).

## 7. Validation Plan

| Layer | What to run / assert |
|---|---|
| Unit | Status enum: inventory-only cannot equal architect_pass |
| Integration | Fixture that hides approach wall → BLOCKED |
| Runtime | Re-run villa-2story recipe; expect failure on old cheat path |
| Regression | Mid-landing geometric suite still reports geometric_ok |
| Acceptance | No experiment README may claim PASSED without architect criteria met |

## 8. Engineering Cost

**M** — primarily QA scripts + status contracts + fixture updates.

## 9. Priority

**P0** — without honesty, every other geometry fix can still be laundered as PASS.

## Out of scope

Automated CNN “beauty” scoring; full jury soul automation without human Read.

## Implementation gate

Do **not** implement from this document alone. Requires explicit future engineering directive plus normal ADR / test / honesty gates.
