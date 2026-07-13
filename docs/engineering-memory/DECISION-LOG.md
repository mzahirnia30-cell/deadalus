# Engineering Decision Log

Permanent Engineering Memory (Master Constitution — Engineering Decisions).  
Append-only narrative; one entry per decision. Does **not** amend governance under Freeze Order.

---

## ED-2026-07-13-001 — Academy M01/M02 gate truth + STOP before M03

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Agent | Continuation assessor (Windows / PowerShell) |
| Class | Engineering Decision (not ADR / not constitution) |
| Status | **Accepted** |

### Context

Mission required verifying contradictory claims: an earlier gate said Module 01 **NOT READY** (01.03–01.09 incomplete); a later parallel run claimed M01+M02 **READY**.

### Search before deciding

- `knowledge/19-blender-academy/MODULE-STATUS.md` — claims both READY/VERIFIED
- Gate reviews: `docs/assessment/2026-07-13-module-01-gate-review.md`, `…-module-02-gate-review.md`
- Peer reviews: `module-01/PEER-REVIEW/2026-07-13-full-module-01.md`, `module-02/PEER-REVIEW/2026-07-13-full-module-02.md`
- Stale ledgers still saying NOT READY: `module-01/README.md`, `knowledge/GRAPH.md` (cluster F), `docs/process/curriculum-policy-v2.md` honesty line, `docs/process/module-gate-review.md` honesty section
- Experiment roots: `experiments/blender-academy-01.*` and `02.*`

### Evidence (executable)

Re-ran **all 18** academy lab runners on this machine (Blender 5.1.2 path present). **TOTAL=18 FAIL=0**, each `results.json` `passed: true`.

### Decision

1. **On-disk truth:** Module 01 and Module 02 are **COMPLETE / VERIFIED**; Gates **READY**; Peer Reviews **PASS WITH LIMITATIONS** (Critical = 0). The later READY claim is correct; earlier NOT READY is **stale**.
2. **No lesson re-authoring required** for 01.03–01.09 or 02.01–02.09 in this session — Understanding Evidence already exists and re-executed successfully.
3. **Module 03 remains LOCKED** — mission STOP forbids unlock/start even though Curriculum Policy v2 unlock criteria are met by M02 Gate READY.
4. **Stale honesty lines** in README / GRAPH / process docs must be corrected to match MODULE-STATUS and gate assessments (integrity, not new governance).

### Confidence

| Claim | Score |
|---|---|
| M01/M02 labs reproducible now | **92%** |
| Gate READY justified | **86%** (M01) / **85%** (M02) per gate reviews |
| Operational MASTERED | **0% claimed** (honestly absent) |

### Risks remaining

- Background labs do not validate gpu/blf on-screen draw (02.08 honesty).
- UI/modal operator depth under-covered.
- Stale “NOT READY” prose may still exist in older assessment notes; treat MODULE-STATUS + Decision Log as current.

### Stop boundary

**Do not start Module 03** in this mission.

---

## ED-2026-07-13-005 — Implemented P0 EP-002 / EP-001 / EP-003

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | Engineering Decision + implementation record |
| Status | **Accepted** |

### First Principles (summary)

| EP | Subsystems | Validation |
|---|---|---|
| EP-002 | Object.hide_render, Camera, host QA contract | Unit: inventory≠architect_pass; wall-hide approach → blocked |
| EP-001 | Mesh datablocks, Boolean Exact, GoalExecution ops | Unit: layouts emit shell; legacy cube flag retained |
| EP-003 | Plan JSON contract, world AABB | Unit: 2 cm drift FAIL; declared inset PASS |

### Evidence

- `pytest` EP-related units: **21 passed** (architect_qa + layouts + dimension_audit + architectural_ops + assemblies)
- Commits: EP-002 then EP-001/003 (reversible)

### Remaining risks

- Full Blender subprocess smoke for shell boolean + villa QA not re-run in this session after layout change
- `architect_pass` still requires human PNG Read (`--human-png-checked`)
- Module 03 remains LOCKED

---

## ED-2026-07-13-002 — Classify “execution > documentation” (no new constitution)

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | Classification under Freeze Order (not new governance) |
| Status | **Accepted** |

### User statement

> During engineering challenges, execution takes precedence over documentation. Documentation is produced only after meaningful engineering progress has been made.

### Classification (Freeze Order — do not create constitution)

| Bucket | Choice |
|---|---|
| New constitution / protocol? | **No** — Freeze Order in effect |
| Maps to existing canon | Constitution Freeze Order v1.0 — Execution Priority (80% Engineering / 20% Documentation); Prefer experiments over discussion |
| Record type | **Engineering Decision** (operational clarification) |
| Future ADR? | Only if repeated conflict with docs-first habits blocks engineering |

### Application this session

Re-ran labs first; only then wrote Decision Log and corrected contradictory status ledgers. Did not invent new Learning Constitution text.

---

## ED-2026-07-13-003 — Classify First Principles Blender protocol (no new constitution)

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | Classification under Freeze Order (not new governance) |
| Status | **Accepted** |

### User statement

Eight-step First Principles checklist before Blender-touching code; implementation is an experiment to validate the engineering model; on discrepancy update model/graph.

### Classification (Freeze Order — do not create constitution)

| Bucket | Choice |
|---|---|
| New constitution / protocol file named `*CONSTITUTION*`? | **No** |
| Record type | **Process guidance** in `docs/process/first-principles-blender.md` |
| Future ADR? | **Yes, candidate** — promote if agents repeatedly skip the checklist |
| Maps to existing canon | Uncertainty First · Lifecycle Implement→Validate · Curriculum Understanding Evidence · Engineering Autonomy |

### Application this session

Encode process doc + this Decision Log entry; then implement directed Phase 7 P0 EPs (EP-002 → EP-001 → EP-003) using the checklist before each code change. **Do not start Module 03.**

---

## ED-2026-07-13-004 — Route: M01+M02 READY → implement P0 EP-002/001/003

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | Engineering Decision |
| Status | **Accepted** |

### On-disk truth (entry)

- Module 01 Gate **READY** · VERIFIED · Peer PASS WITH LIMITATIONS
- Module 02 Gate **READY** · VERIFIED · Peer PASS WITH LIMITATIONS
- Module 03 **LOCKED** (mission STOP)
- EP-001 / EP-002 / EP-003 status was `proposed` — user directive = explicit engineering approval to implement P0 reliability fixes

### Decision

Skip academy lesson work. Implement P0 in INDEX order: **EP-002** honesty gate → **EP-001** wall shell layouts → **EP-003** plan↔mesh ±1 cm. Small reversible commits. Re-run quality gates after each.

---

## ED-2026-07-13-005 — Implemented P0 EP-002 / EP-001 / EP-003

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | Engineering Decision + implementation record |
| Status | **Accepted** |

### First Principles (summary)

| EP | Subsystems | Validation |
|---|---|---|
| EP-002 | Object.hide_render, Camera, host QA contract | Unit: inventory≠architect_pass; wall-hide approach → blocked |
| EP-001 | Mesh datablocks, Boolean Exact, GoalExecution ops | Unit: layouts emit shell; legacy cube flag retained |
| EP-003 | Plan JSON contract, world AABB | Unit: 2 cm drift FAIL; declared inset PASS |

### Evidence

- `pytest` EP-related units: **21 passed** (architect_qa + layouts + dimension_audit + architectural_ops + assemblies)
- Commits: EP-002 then EP-001/003 (reversible)

### Remaining risks

- Full Blender subprocess smoke for shell boolean + villa QA not re-run in this session after layout change
- `architect_pass` still requires human PNG Read (`--human-png-checked`)
- Module 03 remains LOCKED
