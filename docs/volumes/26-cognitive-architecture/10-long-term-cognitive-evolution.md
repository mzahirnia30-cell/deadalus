# Chapter 10 — Long-term Cognitive Evolution

| Field | Value |
|---|---|
| Status | Proposal — the most speculative chapter in this volume; treat every stage description below as hypothesis, not roadmap commitment |
| Validation status of this design | `unverified` |
| Related chapters | all; especially 05 Growth Strategy, 06 Dreaming & Reflection, 08 Engineering Skill Development |

## Purpose

This chapter describes how the loop documented in Chapters 1–9 is meant to compound over years: what accumulates, what decays, what the observable stages of maturation might be, and what structural risks appear only at long horizons. The design premise (from the governance charter) is that **the architecture is the brain and every component is replaceable** — models, tools, and even subsystems will be swapped many times over the system's life. Long-term evolution is therefore the evolution of the *knowledge base, the contracts, and the loop itself*, not of any model.

## Core concepts

- **Compounding assets** — what genuinely accrues: validated entries with honest limitations; calibration history (Ch. 2); skill matrix history (Ch. 8); the record of failed hypotheses (negative results prevent re-exploring dead ends); refined thresholds throughout this volume as calibration data replaces the initial guesses.
- **Decaying liabilities** — what silently rots: version-bound findings, unused skills, Comfort-zone classifications of a changed world, and the volume's own design choices.
- **Loop self-modification** — the mechanism by which the loop improves itself: threshold values, portfolio targets, and gate checklists in Chapters 1–9 are all data, revisable through the same evidence process they enforce. The *invariants* (no assumptions as facts; evidence over assumption; single write-path to knowledge) are not self-modifiable — changing them is a governance act, not a learning act.
- **Model independence over time** — because confidence, zones, and consolidation are properties of *records and processes*, a model swap should preserve the knowledge base intact while resetting execution-dependent calibration (a new model predicts differently). Distinguishing knowledge-owned from model-owned state is a key long-term design task.

## Proposed maturation stages (hypothesis, not schedule)

| Stage | Observable criteria (measurable, not vibes) |
|---|---|
| **S0 — Scaffolded** (current) | Processes exist on paper; `knowledge/INDEX.md` mostly empty; all thresholds are initial guesses |
| **S1 — Recording** | Entries, experiments, and evaluation records accumulate; consolidation keeps the ledger truthful; no calibration claims yet |
| **S2 — Calibrating** | Enough evaluations that calibration curves (Ch. 2) are meaningful; first evidence-based tuning of Ch. 3/4 thresholds |
| **S3 — Self-steering** | Growth Strategy reviews demonstrably change the zone mix; reflection yield is measured; ≥1 domain at skill level 3+ |
| **S4 — Self-extending** | Reflection-generated hypotheses regularly become validated entries (skill level 5 behavior); the loop finds its own next questions faster than external tasking supplies them |

Transitions are recognized retrospectively from metrics, not declared. Each stage's criteria are themselves open to revision at stage S2+.

## What the system should track long-term (proposal)

- **Knowledge-base vitals:** entry counts by status; median entry age since last revalidation; contradiction flags open; consolidation debt.
- **Calibration history:** rolling calibration curves; direction and size of every threshold change with its justification.
- **Skill trajectory:** matrix levels over time; cross-domain entry links.
- **Loop health:** surprise-queue age, reflection yield, research-task closure rates, portfolio deviation.
- **Churn ledger:** model/tool/subsystem swaps and what each swap invalidated — the empirical record of which state was truly model-independent.

## Interfaces

This chapter consumes the recorded outputs of every other chapter and produces exactly one thing: **revision proposals** for the other chapters' parameters and, rarely, structures — routed through consolidation and governance like any other change. It has no runtime subsystem of its own.

## Failure modes and limitations

- **Ossification** — the loop's rules outlive their justification; gates accumulate and learning slows. Counterweight: every threshold carries its justification and revision history; a rule with no recorded justification is a candidate for deletion (the governance canon's proposed deprecation policy applies to process, not just code).
- **Drift** — the opposite failure: constant self-tuning until the invariants erode informally. Counterweight: the explicit invariant/parameter split above.
- **Metric decoupling** — long-term metrics improve while real engineering capability doesn't (Goodhart at system scale). The only honest detector is external: does the system deliver harder engineering work over time? This cannot be fully measured from inside and is flagged as a permanent limitation.
- **Archaeology cost** — decade-scale records become unnavigable; the knowledge base needs curation (merging, superseding, archiving) as a scheduled activity, not an emergency.
- **Survivorship in lessons** — validated successes are legible; abandoned directions vanish unless negative results are deliberately preserved (repo rule) and periodically resurfaced (Ch. 6).

## Open questions

1. What is the right unit of long-term time — calendar time, completed evaluations, or consolidation events? (Affects every decay and stage rule.)
2. After a model swap, exactly which calibration data must be reset vs. retained? Needs a real swap to answer; the churn ledger exists to capture it.
3. Should stage criteria (S1–S4) hard-gate anything (e.g. no threshold self-tuning before S2), or remain descriptive?
4. Who audits the loop itself at long horizons — periodic external review is implied by the metric-decoupling limitation, but its form is undefined.
5. When does this volume itself get revalidated? Proposal: every chapter here is reviewed once the system reaches the stage that exercises it, and its status table updated like any knowledge entry.
