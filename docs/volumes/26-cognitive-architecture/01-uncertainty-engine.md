# Chapter 1 — Uncertainty Engine

| Field | Value |
|---|---|
| Status | Proposal (design doc for a subsystem under concurrent implementation; field names below are proposed, not final) |
| Validation status of this design | `unverified` |
| Related chapters | 02 Self Evaluation, 03 Confidence Estimation, 04 Learning Zones, 09 Research Planning |

## Purpose

The Uncertainty Engine is the subsystem that makes DAEDALUS's ignorance explicit, quantified, and actionable. Its goal is the **continuous reduction of uncertainty, not the achievement of 100% certainty** — a system that reports 100% certainty is presumed miscalibrated. It exists because of two operating invariants: *evidence always overrides assumptions* and *unverified assumptions are never stored as facts*.

Every claim, plan, and capability in the system carries an uncertainty record. Downstream consumers — the planner, the validation engine, learning-zone classification, research planning — read these records instead of guessing.

## Core concepts

- **Confidence score** — 0–100%, attached to every knowledge entry and every plan-level claim. Semantics and update rules are defined in Chapter 3; this chapter only stores and serves them.
- **Evidence level** — how the confidence is grounded. Reuses the repo's validation statuses: `unverified`, `researched`, `experimented`, `validated`. The governance canon additionally proposes evidence grades A/B/C (provenance + recency + reproducibility); that grading is **⚠ PROPOSED** there and treated as optional metadata here.
- **Unknown factor** — a named, specific thing the system knows it does not know (e.g. "p95 latency of X under load Y"). Unknown factors are first-class records, not prose caveats.
- **Risk estimate** — the expected cost of acting while an unknown remains unresolved.
- **Validation plan** — for each material unknown or low-confidence claim, the concrete step that would raise its evidence level (a research task per Chapter 9, or an experiment per `templates/experiment.md`).

## How it works — proposed data model

An **uncertainty record** attached to a claim or plan node:

| Field | Type | Meaning |
|---|---|---|
| `subject_id` | id | Knowledge entry, plan, task, or capability this describes |
| `confidence` | int 0–100 | Per Chapter 3 scale |
| `evidence_level` | enum | `unverified` \| `researched` \| `experimented` \| `validated` |
| `unknown_factors` | list | See below |
| `risk` | object | See below |
| `validation_plan` | link/text | Research task or experiment that would resolve the largest unknown |
| `last_updated`, `update_reason` | date, enum | Audit trail; every change cites an event (research result, experiment, self-evaluation, decay) |

An **unknown factor**:

| Field | Meaning |
|---|---|
| `question` | Falsifiable phrasing of what is unknown |
| `blocks` | Which decision or task cannot proceed safely without it |
| `impact` | `low` / `medium` / `high` — cost of guessing wrong |
| `resolution_path` | `research` (someone knows; go read) or `experiment` (nobody knows for our context; go measure) |
| `status` | `open` / `in-research` / `resolved` |

A **risk estimate** (proposal — deliberately simple until calibration data exists): `risk = impact × likelihood`, where impact ∈ {1,2,3} and likelihood of the unknown biting ∈ {1,2,3}, giving a 1–9 ordinal score. Anything ≥ 6 must have a validation plan before the task proceeds. The thresholds are unvalidated and should be tuned once Self Evaluation (Chapter 2) produces outcome data.

### Invariants

1. No claim without an uncertainty record. Missing record ⇒ treated as `unverified`, confidence ≤ 30%.
2. Confidence and evidence level are coupled: caps per evidence level are defined in Chapter 3.
3. An unknown factor is only closed by evidence, never by fiat.
4. Uncertainty reduction is the success metric: progress = unknowns resolved + confidence changes *in either direction* that are later confirmed correct. Lowering a score on new evidence is a success, not a regression.

## Interfaces

- **→ Learning Zones (Ch. 4):** zone classification consumes `confidence` and open `unknown_factors` counts.
- **→ Research Planning (Ch. 9):** every `open` unknown with `resolution_path = research` must map to a research task.
- **← Self Evaluation (Ch. 2):** prediction-vs-outcome deltas are the main trigger for record updates.
- **← Knowledge Consolidation (Ch. 7):** experiment results change `evidence_level` and confidence.
- **→ Planner / validation engine:** planned integration point — plans referencing low-confidence capabilities should be flagged before execution. The exact contract is owned by the concurrently developed contract layer and is an open question here.

## Failure modes and limitations

- **False precision.** A 1-point confidence scale invites bogus granularity; Chapter 3 mitigates with banded semantics.
- **Unknown unknowns.** The engine only tracks *known* unknowns. Mitigation is procedural (reflection, Ch. 6, hunts for surprise), not structural — surprises in self-evaluation are the only detector.
- **Record rot.** Confidence unchanged for a long period is stale, not stable; see decay proposal in Chapter 3.
- **Gaming.** Any process rewarded for "reducing uncertainty" can close unknowns cheaply. Closure requires linked evidence; audits are an open design task.

## Open questions

1. Storage: markdown front-matter in knowledge entries, a sidecar ledger, or a structured store owned by the runtime subsystem? (Depends on the concurrent Phase 1/2 implementation.)
2. Should risk use expected-cost units (time, rework) instead of a 1–9 ordinal? Ordinal is proposed only because no calibration data exists yet.
3. How do plan-level uncertainty records aggregate from task-level ones — min, product, or weakest-link on the critical path?
4. Who may write records: only automated processes (self-evaluation, consolidation), or also ad-hoc human judgment?
