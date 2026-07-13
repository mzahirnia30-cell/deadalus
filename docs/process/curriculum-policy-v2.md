# DAEDALUS Curriculum Policy Version 2.0

| Field | Value |
|---|---|
| Status | **Canonical** for Academy learning / module progression |
| Date | 2026-07-13 |
| Authority | User-issued Curriculum Policy Update Version 2.0 |
| ADR | [ADR-0025](../adr/ADR-0025-curriculum-policy-v2.md) · Reproducibility [ADR-0026](../adr/ADR-0026-reproducibility-verified.md) · Capability Bar [ADR-0027](../adr/ADR-0027-learning-capability-bar.md) |
| Supersedes | Prior curriculum progression rules that blocked module (or lesson) unlock on **MASTERED** — including any “Module 02 only after Module 01 MASTERED” rule |
| Does not replace | Learning Constitution evidence rules; Knowledge States claim-maturity enums; Lesson States quality gates (incl. **INTEGRATED** before academy **VERIFIED**) |
| Binding addenda | **Reproducibility** required for lesson **VERIFIED**; **Capability Bar** required for operational **MASTERED** / **USED_IN_RUNTIME** (user rules 2026-07-13) |

---

## Core distinction

| Track | Based on | Purpose |
|---|---|---|
| **Learning progression** | **VERIFIED** | Advance to the next lesson / next module |
| **Operational maturity** | **MASTERED** (via runtime reuse) | Prove production-grade reuse |

These tracks are **independent**. **MASTERED never blocks learning progression.**

---

## Understanding Evidence (binding)

Understanding is demonstrated **ONLY** by:

1. **Independent explanation** (agent/user can explain without copying source prose)  
2. **Implementation** (working artifact / lesson package / code)  
3. **Successful execution** (real run under recorded environment)  
4. **Successful validation** (required tests / gates pass with recorded results)

**Rephrasing documentation is NOT evidence of understanding.**

Therefore:

- Paraphrasing Blender docs, manuals, or prior notes into a knowledge entry **alone** cannot advance a lesson to **VERIFIED**.  
- Gate Review must reject “understood because we wrote it down” claims without implementation + execution + validation.  
- Aligns with Learning Constitution: documentation alone is NOT evidence.

---

## Reproducibility (binding for VERIFIED)

Every implementation must be **reproducible**.

Another engineer must be able to reproduce the **same result** using only:

- this repository  
- lesson documentation  
- Blender  
- provided scripts  

| Rule | Effect |
|---|---|
| Reproduce command documented (`REPRO.md` or equivalent exact steps) | Required before lesson **VERIFIED** |
| Fresh reproduction succeeds under recorded environment | Required to **keep** or **reach** lesson **VERIFIED** |
| Reproduction **fails** | Lesson **cannot** reach **VERIFIED**; if already claimed VERIFIED → **downgrade** (typically **VALIDATED** or **NEEDS_REVIEW**) — evidence-driven, no silent keep |
| Scripts/docs unclear or missing | Mark **repro gap** — do **not** invent missing steps or silently retain VERIFIED |

**Do not invent** runners or steps that are not in the repo. Honesty over status.

Canon also: Learning Constitution · [`lesson-states.md`](lesson-states.md) VERIFIED exit · Academy template `templates/academy-lesson.md` · ADR-0026.

---

## Lesson progression

Advance to the next lesson only when **all** of the following hold for the current lesson:

1. Implementation succeeds  
2. Validation succeeds  
3. Required tests pass  
4. **Reproducibility** satisfied (documented exact invoke + successful fresh run, or honest gap → no VERIFIED)  
5. Knowledge / lesson state reaches **VERIFIED**

**MASTERED is not required** to unlock the next lesson.

Academy quality path (unchanged detail rung): reaching **VERIFIED** still requires the Lesson States chain through **INTEGRATED** (cross-ref + graph) before the unlock signal **VERIFIED → NEXT LESSON**. See [`lesson-states.md`](lesson-states.md).

---

## Module progression

Advance to the next module only when **all** of the following hold for the current module:

1. **Every lesson** in the module is **VERIFIED**  
2. **Full Peer Review Protocol** completed with outcome **PASS** or **PASS WITH LIMITATIONS** (zero Critical) — [`peer-review-protocol.md`](peer-review-protocol.md)  
3. Module Gate Review **passes** (Gate Decision **READY** / pass) — [`module-gate-review.md`](module-gate-review.md)  
4. No critical uncertainty remains  

**MASTERED is not required** to unlock the next module.

**Peer Review (binding):** After every completed module, run adversarial self-review (assume incorrect; Q1–Q6 per lesson). Any **Critical** finding → module / affected lessons **NEEDS_REVIEW**; revalidate before VERIFIED / Gate READY. Partial mid-module reviews must not claim module complete.

**Not sufficient:** partial topic VERIFIED sets; missing full Peer Review; Gate **NOT READY**; unresolved critical uncertainty.  
**Default:** Gate **READY WITH LIMITATIONS** does not unlock the next module unless the user later explicitly allows that exception.

### Module 01 → Module 02 (binding under v2)

| Criterion | Required |
|---|---|
| Topics **01.01–01.09** each lesson-**VERIFIED** | Yes |
| Full Peer Review Protocol (zero Critical) | Yes — before Gate READY |
| Module Gate Review **passes** | Yes |
| No critical uncertainty remaining | Yes |
| Module Knowledge state **MASTERED** | **No** — operational only; never blocks M02 |

**Historical honesty (early 2026-07-13):** Module 02 was **LOCKED** while 01.03–01.09 were incomplete and Gate was **NOT READY** — **not** because Module 01 lacked MASTERED.  
**Current honesty (late 2026-07-13):** Module 01 Gate **READY**; Module 02 **COMPLETE / VERIFIED** · Gate **READY**. Module 03 remains **LOCKED** by explicit mission STOP (see `docs/engineering-memory/DECISION-LOG.md` ED-2026-07-13-001), not by missing Gate PASS.

---

## MASTERED (operational maturity only)

**MASTERED** only after operational evidence **and** Capability Bar:

- Used by DAEDALUS Runtime  
- Reused in multiple independent executions  
- No regressions  
- Confidence above threshold  
- **Capability impact** recorded (safer / simpler / deterministic / maintainable / observable / reproducible — at least one concrete how)  
- Phase 7 **Impact Analysis**: at least one engineering subsystem **YES**, or an approved EP path that will land a capability delta  

**Never blocks** lesson or module learning progression.

### Capability Bar (binding for USED_IN_RUNTIME / MASTERED)

Learning purpose: increase DAEDALUS engineering capability — **not** accumulate information.

| Rule | Effect |
|---|---|
| Lesson / knowledge **cannot** improve engineering capability | **Do not** promote beyond **VERIFIED** |
| Impact Analysis: **all** subsystems **NO** (no product-path EP) | Operational track capped at **VERIFIED** — block `USED_IN_RUNTIME` / **MASTERED** |
| Capability impact checklist missing | Block **MASTERED** (see `templates/academy-lesson.md` / `academy-module.md`) |

Evidence milestones toward MASTERED (operational ladder):

```
VERIFIED → USED_IN_RUNTIME → REUSED → MASTERED
```

These milestones document reuse; they do **not** replace Knowledge States enums in [`knowledge-states.md`](knowledge-states.md). Claim-maturity **MASTERED** still means successful real-world usage **plus** Capability Bar under the Learning Constitution (ADR-0027).

---

## Revalidation

Contradictory evidence → **NEEDS_REVIEW** → revalidate → restore **VERIFIED** or **MASTERED** as honesty requires.

```
VERIFIED | MASTERED → NEEDS_REVIEW → REVALIDATED → VERIFIED | MASTERED
```

**Reproducibility failure** (fresh run fails, or required reproduce steps absent/unclear) → demote lesson from **VERIFIED** until a documented, successful reproduction exists. Do not invent missing scripts to preserve status.

### Version evolution (binding)

Knowledge is **version-dependent**. Canon: [`version-evolution.md`](version-evolution.md).

- Every lesson record must stamp **Blender Version**, **Python Version**, **API Version**, **Documentation Revision**, and **Source Revision** from experiment evidence (do not invent).
- Every **VERIFIED** lesson must remain traceable to the Blender version on which it was validated.
- If a future Blender release **changes behavior**, automatically classify affected lessons as **NEEDS_REVALIDATION**.
- **NEEDS_REVALIDATION** is the **version-triggered subtype / reason** that routes into this **NEEDS_REVIEW** revalidation flow — not a separate ladder that replaces `NEEDS_REVIEW`.
- Version **drift** alone (installed binary ≠ recorded stamp) is an **advisory** candidate via `scripts/check_lesson_versions.py` — do not mass-downgrade without evidence of behavior change.

```
VERIFIED | MASTERED → NEEDS_REVALIDATION (reason) → NEEDS_REVIEW → REVALIDATED → VERIFIED | MASTERED
```

---

## Status lifecycles (summary)

### Learning (progression)

```
LEARNING → IMPLEMENTED → VALIDATED → VERIFIED → NEXT LESSON
```

(Academy: **INTEGRATED** remains a required step before claiming **VERIFIED** — see lesson-states.)

### Operational (maturity)

```
VERIFIED → USED_IN_RUNTIME → REUSED → MASTERED
```

### Contradiction

```
VERIFIED | MASTERED → NEEDS_REVIEW → REVALIDATED → VERIFIED | MASTERED
```

---

## What this policy does not do

- Does **not** silently keep **VERIFIED** when reproduction fails or reproduce steps are missing — downgrade or mark gap instead.  
- Does **not** auto-start Module 02 content.  
- Does **not** claim Module 01 Gate **READY** while 01.03–01.09 are incomplete.  
- Does **not** weaken Learning Constitution: docs alone ≠ evidence; **rephrasing ≠ understanding**; VERIFIED needs independent explanation + implementation + execution + validation + **reproducibility**.  
- Does **not** promote beyond **VERIFIED** when Capability Bar / Impact Analysis fail — historical VERIFIED statuses unchanged.  
- Does **not** implement product Engineering Proposals.

---

## Related

- Assessment: [`docs/assessment/2026-07-13-curriculum-policy-v2.md`](../assessment/2026-07-13-curriculum-policy-v2.md)  
- Peer Review Protocol: [`peer-review-protocol.md`](peer-review-protocol.md) · assessment [`docs/assessment/2026-07-13-peer-review-protocol.md`](../assessment/2026-07-13-peer-review-protocol.md)  
- Module Gate Review process: [`module-gate-review.md`](module-gate-review.md)  
- Reproducibility assessment: [`docs/assessment/2026-07-13-reproducibility-verified.md`](../assessment/2026-07-13-reproducibility-verified.md)  
- Capability Bar assessment: [`docs/assessment/2026-07-13-learning-capability-bar.md`](../assessment/2026-07-13-learning-capability-bar.md)  
- Curriculum map: [`knowledge/19-blender-academy/CURRICULUM.md`](../../knowledge/19-blender-academy/CURRICULUM.md)  
- Module ledger: [`knowledge/19-blender-academy/MODULE-STATUS.md`](../../knowledge/19-blender-academy/MODULE-STATUS.md)  
- EP-011 (validator proposal, amended to v2): [`EP-2026-07-13-011-module-01-completion-before-m02.md`](../engineering-proposals/EP-2026-07-13-011-module-01-completion-before-m02.md)  
- Learning Constitution: [`docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md`](../governance/DAEDALUS-LEARNING-CONSTITUTION.md)  
- Version Evolution: [`version-evolution.md`](version-evolution.md) · assessment [`docs/assessment/2026-07-13-version-evolution.md`](../assessment/2026-07-13-version-evolution.md)  
- Knowledge Traceability + Curriculum Versioning: [`traceability/README.md`](traceability/README.md) · assessment [`docs/assessment/2026-07-13-knowledge-traceability.md`](../assessment/2026-07-13-knowledge-traceability.md)  
- ADR-0026 (Reproducibility): [`ADR-0026-reproducibility-verified.md`](../adr/ADR-0026-reproducibility-verified.md)  
- ADR-0027 (Capability Bar): [`ADR-0027-learning-capability-bar.md`](../adr/ADR-0027-learning-capability-bar.md)  
- Academy templates: [`templates/academy-lesson.md`](../../templates/academy-lesson.md) · [`templates/academy-module.md`](../../templates/academy-module.md)  

