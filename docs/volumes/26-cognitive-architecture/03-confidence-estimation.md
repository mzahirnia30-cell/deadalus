# Chapter 3 — Confidence Estimation

| Field | Value |
|---|---|
| Status | Proposal (scale bands and caps below are design choices awaiting calibration data, not validated constants) |
| Validation status of this design | `unverified` |
| Related chapters | 01 Uncertainty Engine, 02 Self Evaluation, 07 Knowledge Consolidation |

## Purpose

Confidence Estimation defines what the 0–100% confidence score *means* and the rules for assigning and changing it. The repo already mandates a 0–100% confidence on every knowledge entry; without shared semantics, "80%" from one process and "80%" from another are incomparable, and `knowledge/INDEX.md` becomes decorative.

## Core concepts

- **Confidence** — the estimated probability that acting on this entry, in its stated scope, produces the expected result. It is about *usefulness in context*, not abstract truth.
- **Evidence-level coupling** — confidence is capped by validation status. Evidence, not enthusiasm, buys the upper bands.
- **Calibration** — the long-run correctness target defined in Chapter 2. Scores exist to be checked against outcomes.
- **Decay** — confidence about changing subjects (tool versions, ecosystem behavior) erodes with time even without contrary evidence.

## How it works

### Proposed scale semantics (banded)

Scores are meaningful at band granularity; single-point differences within a band carry no meaning.

| Band | Label | Operational meaning |
|---|---|---|
| 0–20 | Speculative | An idea or assumption. Never a basis for decisions. Typical for `unverified`. |
| 21–40 | Plausible | Some credible support; use only with a validation plan attached. |
| 41–60 | Researched | Multiple credible sources agree; not yet tested first-hand. Ceiling for `researched`. |
| 61–80 | Tested | First-hand experiment with recorded results in `experiments/`. Ceiling for `experimented`. |
| 81–95 | Validated | Hypothesis confirmed, lessons recorded, limitations known. Requires `validated`. |
| 96–100 | Reserved | Effectively unattainable; per Chapter 1, the goal is uncertainty reduction, not certainty. A 100 is treated as a scoring error. |

### Proposed caps by validation status

| Validation status | Max confidence |
|---|---|
| `unverified` | 30 |
| `researched` | 60 |
| `experimented` | 80 |
| `validated` | 95 |

These caps encode the operating rule that confidence may only reach `validated` levels after an experiment with recorded results. The specific numbers are proposals; tuning them requires calibration data from Chapter 2.

### Update rules (proposal)

1. **Initial score** — assigned at entry creation from evidence at hand, within the status cap.
2. **Evidence events** — research findings, experiment results, and self-evaluation deltas move the score. Every change records `update_reason` (Chapter 1 audit trail).
3. **Asymmetry** — a single disconfirming result outweighs a single confirming one: confirmations move a score up by at most one band per event; a clear disconfirmation can drop it multiple bands and must trigger a status review.
4. **Scope violations don't count against** — an entry failing outside its stated limitations is a scope finding (update *Limitations*), not a confidence drop.
5. **Decay (proposal, unscheduled)** — for entries tagged volatile (e.g. tool-specific behavior), an unrevalidated score older than a threshold (e.g. 12 months) drops one band. Threshold and tagging rules are open questions.

### What this chapter deliberately does not do

No Bayesian updating formula is specified. With near-zero calibration data, a formal posterior would be false precision — worse than honest bands. Revisit once Chapter 2 aggregates exist; this is recorded as an open question, not a rejection.

## Interfaces

- **→ Uncertainty Engine (Ch. 1):** this chapter defines the semantics of the `confidence` field stored there.
- **← Self Evaluation (Ch. 2):** calibration aggregates are the only sanctioned basis for changing the band boundaries and caps above.
- **→ Knowledge Consolidation (Ch. 7):** consolidation applies these rules when writing entries and updating `knowledge/INDEX.md`.
- **→ Learning Zones (Ch. 4):** zone thresholds are expressed in these bands.

## Failure modes and limitations

- **Anchor bias** — initial scores anchor later updates; the asymmetry rule partially compensates.
- **Cap gaming** — running a trivial experiment to unlock the `experimented` cap. Mitigation: consolidation (Ch. 7) checks that the experiment's hypothesis actually bears on the claim.
- **Cross-domain incomparability** — 70% in algorithms and 70% in RAG systems may reflect different evidence cultures. Domain-level calibration curves would detect this; none exist yet.
- **Human-in-the-loop drift** — different assessors score differently. The banded scale reduces but does not remove this.

## Open questions

1. Are four caps right, or should `researched` split into single-source vs. multi-source ceilings (cf. the governance canon's proposed A/B/C evidence grades)?
2. What decay thresholds fit which domains? (Standards decay slowly; AI-performance claims decay fast.)
3. Should confidence be stored as a band label instead of a number to prevent false precision, at the cost of coarser trend tracking?
4. When (at what evaluation count) does moving to a quantitative update rule become justified?
