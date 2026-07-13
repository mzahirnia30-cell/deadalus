# Chapter 6 — Dreaming & Reflection

| Field | Value |
|---|---|
| Status | Proposal (the term "dreaming" is a deliberate metaphor for offline consolidation; no claim of cognitive equivalence is made) |
| Validation status of this design | `unverified` |
| Related chapters | 02 Self Evaluation, 05 Growth Strategy, 07 Knowledge Consolidation, 10 Long-term Cognitive Evolution |

## Purpose

Dreaming & Reflection is DAEDALUS's offline mode: scheduled sessions that run *outside* task execution, when the system is not under delivery pressure. Execution-time learning is local — one task, one delta. Reflection is global: it replays accumulated traces, looks for patterns that no single task reveals, and generates hypotheses for future experiments. It is the mechanism by which the system learns from what it *already did* without doing anything new.

The name is a metaphor borrowed from memory-consolidation language. The engineering content is: batch analysis of execution traces and evaluation records, decoupled from execution.

## Core concepts

- **Trace replay** — re-reading execution traces, plans, and evaluation records (Ch. 2) as a batch, looking for cross-task patterns invisible at the single-task level.
- **Pattern candidate** — a recurring observation extracted from replay (e.g. "tasks touching subsystem X are consistently underestimated"). A pattern candidate is `unverified` by definition — reflection can never mint validated knowledge directly.
- **Hypothesis generation** — converting pattern candidates into falsifiable hypotheses suitable for `templates/experiment.md`, or into research questions for Chapter 9.
- **Counterfactual review** — for surprises and failures, asking what recorded knowledge, had it existed, would have changed the plan. The answer is a knowledge-gap record, which is the most direct generator of high-value research tasks.
- **Session** — reflection happens in bounded, scheduled sessions with recorded inputs and outputs, not as a continuous background hum. This keeps it auditable and keeps its outputs traceable.

## How it works — proposed session structure

**Inputs:** evaluation records since the last session (with the surprise queue first), execution traces, current `knowledge/INDEX.md` state, open unknown factors, portfolio metrics (Ch. 5).

**Phases:**

1. **Surprise review** — for each queued surprise: counterfactual review, knowledge-gap record, and where warranted a re-zoning proposal for similar future tasks.
2. **Pattern sweep** — batch statistics over evaluation records: estimation bias by domain, surprise rate by zone, repeated failure signatures, entries frequently relied on but never revalidated.
3. **Hypothesis generation** — each pattern candidate becomes at most one falsifiable hypothesis or research question. Unconverted candidates are recorded and dropped; hoarding vague insights is noise, not memory.
4. **Consolidation handoff** — any output that should change stored knowledge goes through Chapter 7's gate. Reflection itself writes nothing to `knowledge/` directly.
5. **Strategy input** — portfolio observations are handed to the Growth Strategy review (Ch. 5).

**Outputs (all recorded):** knowledge-gap records, experiment hypotheses, research questions, re-zoning proposals, strategy observations. Every output links to the trace/evaluation evidence it came from.

### Session record (proposal)

`{session_id, date, inputs_window, surprises_reviewed, patterns_found[], hypotheses_emitted[], gaps_recorded[], time_spent}` — so reflection's own yield can be measured (hypotheses that later validated ÷ hypotheses emitted) and reflection is subject to self-evaluation like everything else.

## Interfaces

- **← Self Evaluation (Ch. 2):** the surprise queue and evaluation aggregates are the primary inputs.
- **→ Knowledge Consolidation (Ch. 7):** the only path by which reflection outputs touch stored knowledge.
- **→ Research Planning (Ch. 9):** knowledge-gap records and research questions become research tasks.
- **→ Growth Strategy (Ch. 5):** hosts or feeds the strategy review cycle.
- **← Execution/observability layer:** requires structured traces from the runtime (the concurrent Phase 1/2 work includes structured JSON logging; the exact trace schema this chapter needs is an open integration question).

## Failure modes and limitations

- **Apophenia** — batch pattern-hunting over small samples finds patterns in noise. Mitigation: pattern candidates are always `unverified` and must survive an experiment before influencing decisions; minimum-sample thresholds are an open question.
- **Reflection debt** — sessions skipped under pressure; the surprise queue grows stale and loses context. Queue age should be a tracked health metric.
- **Insight hoarding** — accumulating unfalsifiable "lessons" that bloat the knowledge base; countered by the convert-or-drop rule in phase 3.
- **Self-confirmation** — reflection reviewing its own past outputs favorably. The yield metric must be computed from consolidation outcomes (Ch. 7), not self-assessed.
- This chapter assumes traces are complete enough to replay. Where execution is not instrumented, reflection degrades to reviewing evaluation records only.

## Open questions

1. Cadence and trigger: calendar-based, N-evaluations-based, or surprise-queue-depth-based?
2. Minimum sample sizes for the pattern sweep to run at all (statistical question — research, not assumption).
3. Should replay include re-simulating alternative plans through the execution simulator once it exists, or is that a later evolution stage (Ch. 10)?
4. How much reflection time per unit of execution time is worth it? No basis for a number yet; needs measurement.
