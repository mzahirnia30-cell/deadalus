---
name: daedalus-knowledge-lifecycle
description: >-
  Enforces DAEDALUS Knowledge Engineering Lifecycle for research, experiments,
  and knowledge writes. Use when adding/updating knowledge entries, experiments,
  INDEX, graph edges, CONFLICTS, or engineering/knowledge proposals; when
  multi-agents learn a concept; or when promoting validation status / Knowledge
  state. Never skip Cross-Reference, Peer Consistency Check, or Knowledge Graph Update.
---

# DAEDALUS — Knowledge Engineering Lifecycle

**Role:** Process skill under the frozen Master Constitution + Learning Constitution addendum — not new governance authorship.  
**Canon:** `docs/process/knowledge-engineering-lifecycle.md`  
**Knowledge states:** `docs/process/knowledge-states.md`  
**Lesson states (Academy topic unlock):** `docs/process/lesson-states.md`  
**Version Evolution:** `docs/process/version-evolution.md`  
**Learning Mode law:** `docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md` (ADR-0024) · rule `.cursor/rules/daedalus-learning-constitution.mdc`

## Mandatory pipeline

```
Research → Understand → Model → Implement → Test → Validate → Cross-Reference
  → Engineering Proposal → Experiment → Evidence Collection → Peer Consistency Check
  → Verified Knowledge → Knowledge Graph Update → Continuous Monitoring
```

**Never skip:** Cross-Reference · Peer Consistency Check · Knowledge Graph Update.

## Knowledge states (maturity)

```
LEARNING → IMPLEMENTED → VALIDATED → VERIFIED → MASTERED → MONITORED → NEEDS_REVIEW
```

- Parallel to INDEX **validation status** (`unverified`…`validated`) — **do not replace INDEX Status**.
- **VERIFIED** only after implementation + validation (docs alone ≠ evidence).
- **MASTERED** only after successful real-world usage **and** Capability Bar (capability impact + Phase 7 Impact Analysis — ADR-0027). No capability delta → stay VERIFIED max.
- `NEEDS_REVIEW` demotes when evidence decays or conflicts appear.
- New entries: set `Knowledge state:` on `templates/knowledge-entry.md`.
- Validator: `python scripts/validate_knowledge_states.py`

## Lesson states (Blender Academy topic unlock)

```
LEARNING → IMPLEMENTED → VALIDATED → INTEGRATED → VERIFIED → NEXT LESSON
```

- Canon: `docs/process/lesson-states.md`.
- **INTEGRATED** = cross-ref + knowledge graph + related DAEDALUS modules (required before academy VERIFIED).
- Topic unlock = **VERIFIED → NEXT LESSON** (not MASTERED). Module unlock (Curriculum Policy v2): all lessons **VERIFIED** + full Peer Review (zero Critical) + Gate PASS — **MASTERED never blocks learning.**
- **Understanding Evidence:** independent explanation + implementation + successful execution + successful validation. **Rephrasing documentation is NOT evidence of understanding.** Canon: `docs/process/curriculum-policy-v2.md`.
- **Reproducibility (VERIFIED):** another engineer must reproduce from repository + lesson docs + Blender + provided scripts. Fail → cannot VERIFIED / downgrade. `REPRO.md` required. ADR-0026.
- **Version Evolution:** stamp Blender / Python / API / Documentation / Source from experiment evidence (never invent). Behavior-changing releases → **NEEDS_REVALIDATION** (subtype) into **NEEDS_REVIEW**. Drift alone is advisory (`scripts/check_lesson_versions.py`). Canon: `docs/process/version-evolution.md`.
- **Peer Review Protocol (academy modules):** after every completed module — adversarial Q1–Q6 per lesson; Critical → `NEEDS_REVIEW`. Gate READY requires full Peer Review (zero Critical). Canon: `docs/process/peer-review-protocol.md` · Gate: `docs/process/module-gate-review.md` · template: `templates/module-peer-review.md`. Partial reviews must not claim module complete.
- Do not binge past the unlocked successor topic.

## Hard rules

1. **Evidence overrides assumptions.** Unverified claims stay `unverified`.
2. **Contradictions** → dual hypotheses in `knowledge/CONFLICTS.md` + experiment — never silent overwrite (Phase 6); set Knowledge state `NEEDS_REVIEW` when promoting is unsafe.
3. **Do NOT auto-implement Engineering Proposals** (`approval_state: pending` until human approval). See `docs/process/engineering-proposals-phase7.md`.
4. **Do NOT binge** new مباحث / domains — only the mandated NEXT (e.g. مبحث ۵ after ۱–۴).
5. INDEX `validated` requires a confirming experiment with recorded results + INDEX update; Knowledge state `VERIFIED` additionally needs peer consistency + impl package.
6. Architecture PASS claims also require `.cursor/skills/design-architect-visual-qa` (read PNGs).

## Agent checklist (every knowledge/experiment mission)

```
- [ ] 1–2 Research + Understand (sources dated) — Knowledge state LEARNING
- [ ] 3–4 Model + Implement draft via templates/knowledge-entry.md — IMPLEMENTED
- [ ] 5–6 Test + Validate (incl. visual QA when 3D)
- [ ] 7 Cross-Reference related INDEX entries / RELATED.md
- [ ] 8 Engineering Proposal only if system change needed — do not apply
- [ ] 9–10 Experiment + Evidence paths in experiments/ — toward VALIDATED
- [ ] 11 Peer Consistency (second agent or human; CONFLICTS reviewed)
- [ ] 12 Verified Knowledge — update entry + knowledge/INDEX.md — VERIFIED
- [ ] 13 Knowledge Graph Update — edges.md + RELATED + GRAPH cluster if needed
- [ ] 14 Continuous Monitoring note / demote if evidence breaks — MONITORED or NEEDS_REVIEW
- [ ] Set Knowledge state enum; keep Validation status in sync with mapping
- [ ] Stamp templates/lifecycle-checkpoint.md
- [ ] Fill templates/knowledge-graph-node.md block on the entry
```

## Multi-agent split

| Role | Owns | Must not |
|---|---|---|
| Author | Entry draft, experiment run, evidence paths | Mark INDEX `validated` alone; apply proposals; claim MASTERED without reuse **or** without Capability Bar / Impact Analysis |
| Peer reviewer | Consistency vs peers, CONFLICTS dual-hypotheses | Rewrite author’s entry without note |
| Graph steward | `edges.md`, `RELATED.md`, validator | Invent binge `future` topics |
| Proposal clerk | `improvement-proposal` / `knowledge-proposal` pending | Merge/implement without approval |

Load `design-orchestration` when parallel design agents also run.

## Failure routing

| Failure | Action |
|---|---|
| Bad sources / confusion | Restart Research → Understand; Knowledge state LEARNING or NEEDS_REVIEW |
| Red tests / bad meshes | Restart Implement → Test / Validate; stay IMPLEMENTED or NEEDS_REVIEW |
| Peer conflict | CONFLICTS + Experiment; Knowledge state NEEDS_REVIEW |
| Proposal temptation mid-flight | Stop coding product change; write pending proposal |
| Orphan after verify | Block done until Graph Update |
| Evidence decay | Demote to NEEDS_REVIEW; do not keep MASTERED/MONITORED |
| Version behavior change | NEEDS_REVALIDATION reason → NEEDS_REVIEW; revalidate under new stamp (`version-evolution.md`) |

## Pointers

- Learning Constitution: `docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md`
- Knowledge states: `docs/process/knowledge-states.md`
- Lesson states: `docs/process/lesson-states.md`
- Version Evolution: `docs/process/version-evolution.md`
- Knowledge Traceability: `docs/process/traceability/README.md`
- Freeze Order: `docs/governance/DAEDALUS-CONSTITUTION-FREEZE-ORDER.md`
- Lifecycle: `docs/process/knowledge-engineering-lifecycle.md`
- Peer Review Protocol: `docs/process/peer-review-protocol.md`
- Module Gate Review: `docs/process/module-gate-review.md`
- Phase 6: `knowledge/GRAPH.md`, `knowledge/CONFLICTS.md`
- Phase 7: `docs/process/engineering-proposals-phase7.md` (Impact Analysis ↔ MASTERED Capability Bar)
- Capability Bar: ADR-0027 · `docs/assessment/2026-07-13-learning-capability-bar.md`
- Templates: `templates/knowledge-entry.md`, `lifecycle-checkpoint.md`, `experiment.md`, `knowledge-graph-node.md`, `module-peer-review.md`, `academy-lesson.md`, `academy-module.md`, `traceability.md`, `lesson-record.md`
- Validators: `scripts/validate_knowledge_states.py`, `scripts/validate_knowledge_graph.py`, `scripts/check_lesson_versions.py` (advisory), `scripts/validate_lesson_traceability.py`
