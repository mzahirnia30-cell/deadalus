# Chapter 5 — Growth Strategy

| Field | Value |
|---|---|
| Status | Proposal (portfolio targets below are starting hypotheses, not validated ratios) |
| Validation status of this design | `unverified` |
| Related chapters | 04 Learning Zones, 08 Engineering Skill Development, 09 Research Planning, 10 Long-term Cognitive Evolution |

## Purpose

Growth Strategy is the policy layer that decides *where* DAEDALUS spends its learning effort. The zone model (Chapter 4) classifies tasks; this chapter decides what mix of zones the system should deliberately maintain, so that capability grows on purpose rather than as a side effect of whatever work happens to arrive. Without a strategy, systems drift to the Comfort zone (cheap, low-surprise) and stagnate, or chase novelty and never consolidate.

## Core concepts

- **Zone portfolio** — the distribution of active work across Comfort/Learning/Growth/Fear-derived tasks over a planning window.
- **Capability frontier** — the set of capabilities adjacent to what is already validated: reachable through Learning or Growth work without passing through Fear. Frontier work compounds fastest because it reuses existing validated knowledge.
- **Deliberate Fear-zone entry** — scheduled research campaigns into high-uncertainty areas chosen for strategic value, as opposed to stumbling into Fear when a task demands it.
- **Consolidation debt** — experiments run but not consolidated (Ch. 7), entries at `experimented` never pushed to `validated`, lessons unrecorded. Growth that outruns consolidation produces motion without capability.
- **Domain balance** — coverage across the 11 engineering domains in `knowledge/` (Chapter 8 tracks the per-domain state this policy reads).

## How it works — proposed mechanism

### Portfolio targets (starting hypothesis, to be tuned by outcomes)

| Zone of active work | Target share | Rationale |
|---|---|---|
| Comfort | 40–60% | Delivery and reliability; also generates decay-detection signal |
| Learning | 20–35% | The main engine of new validated knowledge |
| Growth | 10–20% | Converts validated knowledge into new registered capabilities |
| Fear (as research, Ch. 9) | 5–15% | Strategic option-buying; executed as research tasks, never as direct execution |

These numbers are proposals with no experimental basis yet; the honest claim is only the ordering (Comfort largest, Fear smallest but non-zero) and the requirement that **no zone's share is 0%** for a sustained period.

### Selection heuristics (proposal)

When choosing the next Learning/Growth investment, prefer, in order:

1. **Unblocking value** — knowledge that unblocks the most queued tasks (count of `blocks` references in open unknown factors, Ch. 1).
2. **Frontier adjacency** — builds on entries already `validated`.
3. **Cross-domain leverage** — concepts appearing in several domains' checklists (e.g. caching, queueing) over single-domain niches.
4. **Decay repair** — revalidating high-use entries whose confidence has decayed.

### Strategy review cycle (proposal)

Each review window (cadence: open question; reflection sessions in Ch. 6 are the natural host):

1. Measure the realized zone mix vs. targets.
2. Measure consolidation debt (experiments without consolidated entries; entries stuck at `experimented`).
3. Check domain balance from Chapter 8's skill matrix.
4. Adjust the next window's task selection; record the decision and its predicted effect — the strategy itself is subject to self-evaluation (Ch. 2).

## Interfaces

- **← Learning Zones (Ch. 4):** supplies zone classifications; the portfolio is computed over them.
- **← Engineering Skill Development (Ch. 8):** supplies the per-domain skill matrix used for domain balance.
- **→ Research Planning (Ch. 9):** the Fear-zone share of the portfolio materializes as scheduled research tasks.
- **→ Knowledge Consolidation (Ch. 7):** the consolidation-debt metric constrains how much new experimentation the strategy may schedule.
- **← Self Evaluation (Ch. 2):** strategy decisions carry predictions and get evaluated like any other significant task.

## Failure modes and limitations

- **Comfort collapse** — external delivery pressure pushes the Learning/Growth share to zero; the portfolio target exists to make this visible as a tracked deviation, not to magically prevent it.
- **Novelty churn** — many experiments, no consolidation; capped by the consolidation-debt constraint.
- **Local maxima** — pure frontier-adjacency never enters distant high-value territory; the mandatory non-zero Fear share is the counterweight.
- **Strategy theater** — targets set and ignored. Mitigation: the review cycle produces evaluated records; a strategy that is never reviewed is marked stale like any decayed knowledge.
- The portfolio assumes the system controls a meaningful fraction of its own task selection. Where all work is externally dictated, this chapter degrades to a reporting function.

## Open questions

1. What is the right review cadence — per reflection session, weekly, per N completed tasks?
2. Should consolidation debt be a hard cap (block new experiments beyond a limit) or a soft signal? Hard caps are honest but brittle under deadline pressure.
3. How is "unblocking value" computed before there are many recorded unknown factors — is there a cold-start heuristic?
4. Does strategy need an explicit budget model (hours/tokens/runs), or is share-of-active-tasks a sufficient proxy?
