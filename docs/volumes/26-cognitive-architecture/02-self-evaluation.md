# Chapter 2 — Self Evaluation

| Field | Value |
|---|---|
| Status | Proposal |
| Validation status of this design | `unverified` |
| Related chapters | 01 Uncertainty Engine, 03 Confidence Estimation, 06 Dreaming & Reflection, 07 Knowledge Consolidation |

## Purpose

Self Evaluation is the discipline of comparing what DAEDALUS *predicted* against what actually *happened*, after every significant task. Without it, confidence scores are opinions and the growth pipeline has no feedback signal. It is the system's answer to "how would we know if we were wrong?" — asked routinely, not only after failures.

## Core concepts

- **Prediction record** — before executing a significant task, the system states expected outcome, expected difficulty, expected duration/cost, and the confidence behind each. A prediction that cannot be written down falsifiably indicates the task belongs in the Fear or Learning zone (Chapter 4), not in execution.
- **Outcome record** — what actually happened, measured where possible. For performance work this is mandatory before/after measurement per the operating rules.
- **Evaluation delta** — the structured diff between prediction and outcome. Deltas, not outcomes alone, are the learning signal: a success that was predicted teaches little; a success that was *not* predicted reveals a model error just as a failure does.
- **Surprise** — an outcome whose prediction confidence was high but which was wrong. Surprises are the highest-value events in the system: they expose unknown unknowns and are the primary input to reflection (Chapter 6).
- **Calibration** — over many evaluations, of the claims made at N% confidence, roughly N% should hold. Calibration is a property of the whole system, measurable only in aggregate.

## How it works — proposed mechanism

Evaluation runs at task completion (and at abandonment — abandoned tasks are evaluated, not discarded):

1. Retrieve the prediction record. No prediction ⇒ log a process violation; the outcome can still be recorded but produces no calibration data.
2. Record the outcome with the same fields the prediction used.
3. Compute the delta per field: `correct` / `partially correct` / `wrong`, plus magnitude for numeric fields (e.g. duration ratio).
4. Classify: `expected-success`, `expected-failure`, `surprise-success`, `surprise-failure`.
5. Emit update events to the Uncertainty Engine: which knowledge entries and capabilities the prediction relied on, and in which direction the evidence points.
6. Queue surprises for reflection (Chapter 6) and, where an experiment was involved, hand results to consolidation (Chapter 7).

### Proposed evaluation record fields

| Field | Meaning |
|---|---|
| `task_id`, `zone` | Task and its learning zone at planning time |
| `predictions[]` | `{claim, predicted_value, confidence}` |
| `outcomes[]` | `{claim, actual_value, measurement_method}` |
| `deltas[]` | `{claim, verdict, magnitude}` |
| `classification` | one of the four classes above |
| `knowledge_refs[]` | Entries in `knowledge/` whose confidence this evidence bears on |
| `lessons` | Free text; feeds the entry's "Lessons learned" section |

### Aggregate metrics the system should track (proposal)

- **Calibration curve** — predicted confidence vs. observed hit rate, in 10-point bands.
- **Surprise rate per zone** — Comfort-zone tasks producing surprises indicate misclassified zones or decayed knowledge.
- **Estimation bias** — median ratio of actual to predicted duration/cost.

## Interfaces

- **→ Uncertainty Engine (Ch. 1):** deltas are the main runtime trigger for confidence updates.
- **→ Confidence Estimation (Ch. 3):** aggregate calibration data is the only legitimate basis for tuning the scoring rules themselves.
- **→ Learning Zones (Ch. 4):** surprise rate per zone feeds back into zone-classification thresholds.
- **→ Dreaming & Reflection (Ch. 6):** the surprise queue is reflection's primary input.
- **← Planner:** must emit prediction records at plan time for this chapter to work at all — an integration requirement on the concurrent Phase 1/2 work, currently an open question.

## Failure modes and limitations

- **Hindsight contamination.** Predictions written or edited after the outcome are worthless. Prediction records must be immutable once execution starts.
- **Vanity evaluation.** Recording only successes destroys calibration. The operating rules already require keeping negative results; this chapter depends on that rule being enforced.
- **Metric fixation.** Optimizing the calibration curve directly (e.g. by only predicting safe things) is possible; zone-mix requirements in Chapter 5 are the counterweight.
- **Cost.** Full evaluation on every trivial task is overhead; "significant" needs a working definition. The governance canon's proposed test (costly to reverse / changes an interface / crosses a boundary / touches an invariant) is a candidate.

## Open questions

1. What is the minimum prediction set for a task to count as evaluable — outcome only, or outcome + difficulty + cost?
2. Should partial credit in deltas use a numeric score (enables aggregation) or stay categorical (harder to game)?
3. How many evaluations are needed before calibration data is meaningful enough to tune Chapter 3 rules? (Statistical question; needs research, not assumption.)
4. Where do evaluation records live — alongside experiments, or in a dedicated ledger?
