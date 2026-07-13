# Chapter 4 — Learning Zones

| Field | Value |
|---|---|
| Status | Proposal (zone definitions are design commitments; numeric thresholds are unvalidated) |
| Validation status of this design | `unverified` |
| Related chapters | 01 Uncertainty Engine, 03 Confidence Estimation, 05 Growth Strategy, 09 Research Planning |

## Purpose

Learning Zones classify every major task by how well the system's validated knowledge covers it. **Zones are engineering states, not emotions** — the names borrow from learning psychology as mnemonics, but each zone is defined by measurable uncertainty properties and each carries mandatory process consequences. Every major task identifies its zone before execution; the zone determines what safeguards, evidence, and process the task requires.

## Core concepts — the four zones

| Zone | Definition (engineering state) | Process consequence |
|---|---|---|
| **Comfort** | Known and validated: the task is covered by `validated` entries and previously exercised capabilities | Execute directly; standard self-evaluation; watch for decay |
| **Learning** | Controlled experimentation: mostly covered, with specific bounded unknowns that an experiment can resolve | Requires an experiment plan (`templates/experiment.md`) with a falsifiable hypothesis before proceeding |
| **Growth** | New capability creation: the task builds something the system has never had, composing partly-validated pieces | Requires a validation plan, explicit risk estimate, and staged execution (simulate/dry-run where the execution simulator supports it) |
| **Fear** | High uncertainty: critical unknowns with high impact, or no credible knowledge coverage at all | **Blocked from direct execution.** Requires research (Ch. 9) and validation first; work proceeds only by first converting the task into Learning/Growth-zone subtasks |

The Fear zone is not a place to avoid — it is where the highest-value future capabilities live. It is a state that mandates *research before action*, never a reason to abandon a goal.

## How it works — proposed classification

Inputs, per task, from the Uncertainty Engine:

- `C_min` — lowest confidence among knowledge entries/capabilities the task depends on
- `U_high` — count of open unknown factors with `impact = high`
- `U_any` — count of all open unknown factors
- `novel` — boolean: does the task create a capability absent from the capability registry?

Proposed decision rules, evaluated top-down (first match wins):

1. `U_high ≥ 1` **or** `C_min ≤ 30` → **Fear**
2. `novel = true` → **Growth**
3. `U_any ≥ 1` **or** `C_min ≤ 60` → **Learning**
4. otherwise (`C_min ≥ 61`, no open unknowns) → **Comfort**

The thresholds reuse the confidence bands of Chapter 3 (≤30 = speculative/plausible cap for `unverified`; ≤60 = `researched` ceiling). They are proposals pending calibration data.

### Zone transitions (state machine)

Zones are per-task but tasks can be re-zoned as evidence arrives:

- **Fear → Learning/Growth:** research tasks close all high-impact unknowns and lift `C_min` above 30.
- **Learning → Comfort:** the experiment completes, results consolidate (Ch. 7), and dependencies reach `validated`.
- **Growth → Comfort:** the new capability is registered and has at least one evaluated successful use.
- **Comfort → Learning (demotion):** a Comfort-zone task produces a surprise (Ch. 2), or dependency confidence decays below threshold. Demotion is normal and expected — treating it as failure would incentivize hiding surprises.

There are no legal direct transitions from Fear to Comfort: something must be researched *and* tested in between.

### Data tracked per task (proposal)

`{task_id, zone, classified_at, inputs: {C_min, U_high, U_any, novel}, rezone_history[]}` — kept so that surprise-rate-per-zone (Ch. 2) can audit whether classification is honest.

## Interfaces

- **← Uncertainty Engine (Ch. 1):** supplies all classification inputs.
- **→ Growth Strategy (Ch. 5):** the zone mix across the task portfolio is the strategy's steering variable.
- **→ Research Planning (Ch. 9):** every Fear-zone classification must emit research tasks for its blocking unknowns.
- **→ Self Evaluation (Ch. 2):** zone recorded at planning time; surprise rate per zone audits threshold quality.
- **→ Planner / execution simulator:** intended enforcement point for the Fear-zone execution block; the contract belongs to the concurrent Phase 1/2 implementation (open question).

## Failure modes and limitations

- **Zone inflation** — classifying Learning work as Comfort to skip experiment overhead. Detector: elevated Comfort-zone surprise rate.
- **Fear paralysis** — everything novel scores as Fear if unknowns are enumerated too generously; the `impact` field exists precisely to distinguish blocking unknowns from noise.
- **Stale comfort** — the Comfort zone silently rots as the world changes; mitigated only by decay rules (Ch. 3) and demotion-on-surprise.
- **Granularity** — a large task usually spans zones. Classification applies at the level where work is planned; large tasks should be decomposed until each unit has a single honest zone.

## Open questions

1. Should `C_min` (weakest link) be replaced by a criticality-weighted aggregate? Weakest-link is proposed for being conservative and simple.
2. Does `novel` need grades (composing validated pieces vs. genuinely unprecedented), i.e. should Growth split?
3. What surprise-rate threshold triggers automatic re-tuning of the classification rules?
4. Who can override a zone, and is an override recorded as a tracked risk acceptance (cf. the governance canon's proposed debt records)?
