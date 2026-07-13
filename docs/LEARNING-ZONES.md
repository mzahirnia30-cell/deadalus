# Learning Zones as Engineering States

Every major task in DAEDALUS identifies which zone it operates in. Zones are
**engineering states**, not feelings: they are derived deterministically from
declared familiarity and declared worst-case risk by
`uncertainty.classify_zone()` (ADR-0013), and recorded with each
`DecisionAssessment`.

| Zone | Definition (deterministic table) | Engineering posture |
|---|---|---|
| **Comfort** | familiarity ≥ 0.75 and worst risk `low` | Standard techniques; full speed; minimal ceremony (one-line notes, not full ADRs) |
| **Learning** | familiarity ≥ 0.4 with risk ≤ medium, or high familiarity with elevated risk | Known techniques, new territory; write down what is being learned; normal test discipline |
| **Growth** | familiarity < 0.4 with manageable (low/medium) risk | Genuinely new; smallest falsifiable experiments first; expect and record negative results |
| **Fear** | any `critical` risk, or `high` risk with familiarity < 0.4 | Stop. De-risk before building: open a Research Task, split the work, or add a reversible seam. Never enter Fear-zone work silently |

## Rules

1. A zone claim without a recorded `DecisionAssessment` (confidence, evidence
   level, unknowns, risks, validation plan) is invalid.
2. Fear-zone work requires explicit Owner approval and a de-risking plan first.
3. Growth-zone work must produce a knowledge entry or experiment record in
   `knowledge/` / `experiments/` — that is the point of being there.
4. Zone distribution is reviewed per increment: all-Comfort means stagnation;
   sustained Fear means the architecture is failing to isolate risk.

## This increment (2026-07-13)

| Workstream | Zone | Assessment basis |
|---|---|---|
| Contract layer, task graph, logging | Comfort | Standard techniques, low risk |
| Semantic + lifecycle validation | Learning | Known techniques, new rule set |
| Simulator + adapter seam | Learning | New design, side-effect-free by construction |
| Uncertainty engine | Growth | New modeling; heuristics documented and tested for monotonicity |
| Contract reconstruction (before originals were recovered) | Growth | Reverse-engineering under uncertainty; resolved by evidence when the original repo was found |

## Open research task

**RT-1:** Calibrate confidence heuristics against actual outcomes once enough
decision records accumulate (blocked on: real executions producing measurable
results). Until then, all confidence values are labeled estimates.
