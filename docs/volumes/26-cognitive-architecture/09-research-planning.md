# Chapter 9 — Research Planning

| Field | Value |
|---|---|
| Status | Proposal, anchored in existing law: the source hierarchy and "never convert assumptions into architecture" are LAW in `DAEDALUS_GOVERNANCE.md` §3; the task lifecycle below is proposal |
| Validation status of this design | mixed — evidence standard is repo/governance law; workflow details are `unverified` |
| Related chapters | 01 Uncertainty Engine, 04 Learning Zones, 06 Dreaming & Reflection, 07 Knowledge Consolidation |

## Purpose

Research Planning is the rule that **unknown information becomes a research task — never an assumption**. When the system hits something it does not know, there are exactly two legal moves: open a research task (someone already knows; go find credible sources) or design an experiment (nobody knows for this context; go measure). Guessing and proceeding is not a legal move. This chapter defines how research tasks are created, sourced, executed, and closed.

## Core concepts

- **Research task** — a first-class work item created from an unknown factor (Ch. 1), a Fear-zone classification (Ch. 4), a reflection knowledge gap (Ch. 6), or a domain checklist item (Ch. 8).
- **Acceptable sources** — in priority order: **official documentation, standards, peer-reviewed research, validated open source** (well-maintained, examined code), then industry best practice as the weakest acceptable tier. This hierarchy is governance law. The governance canon further proposes (⚠ PROPOSED, unratified) that provenance beats format, that reproducible observed behavior outranks the hierarchy on conflict, and A/B/C evidence grading — treated here as recommended practice pending ratification.
- **Minimum acceptable evidence** — declared per task at creation: what evidence tier and how much agreement is required before the question counts as answered. Prevents both premature closure and endless research.
- **Research vs. experiment boundary** — research resolves questions whose answers exist in credible sources; experiments resolve questions about *this system in this context*. Many tasks are research-then-experiment: sources narrow the hypothesis, the experiment tests it here.
- **Version binding** — findings about tools and libraries record version and date; an undated claim about a moving target is not a finding.

## How it works — proposed task lifecycle

```
open → scoped → in-research → answered → consolidated
                     ↓
                inconclusive → (escalate to experiment | park with reason)
```

### Task record (aligned with the governance canon's Research Task template)

| Field | Meaning |
|---|---|
| `id`, `date` | Identity |
| `question` | One falsifiable/answerable question. Multi-question tasks are split |
| `why_it_blocks` | The decision or task waiting on this (from the unknown factor's `blocks`) |
| `origin` | unknown factor / Fear-zone task / reflection gap / checklist item / strategy |
| `min_evidence` | Required tier from the hierarchy + agreement rule (e.g. "official docs, confirmed by source code") |
| `findings[]` | `{claim, source, source_tier, version, date_accessed}` |
| `conflicts[]` | Disagreements between sources, logged not smoothed over |
| `answer` | The synthesized answer, with explicit residual uncertainty |
| `status` | Lifecycle state above |

### Closure rules

- **Answered** requires findings meeting `min_evidence`, with conflicts either resolved (with reasoning) or carried into residual uncertainty.
- **Inconclusive** is a legitimate outcome: sources absent, contradictory, or below the minimum tier. The recorded escalation options are (a) design an experiment, (b) park the question and keep the dependent task in its Fear/Learning zone. Silent downgrade of `min_evidence` to force closure is prohibited.
- Every closed task hands its findings to consolidation (Ch. 7), which records them as `researched` entries (or updates existing ones) — research alone never yields `experimented` or `validated`.

### Time-boxing (proposal)

Research tasks get a time box at scoping. Expiry forces an explicit decision — extend (with reason), escalate to experiment, or park — instead of open-ended reading.

## Interfaces

- **← Uncertainty Engine (Ch. 1):** unknown factors with `resolution_path = research` must each map to a task; the engine's records link back on closure.
- **← Learning Zones (Ch. 4):** Fear-zone classification emits research tasks for blocking unknowns; task closure enables re-zoning.
- **← Dreaming & Reflection (Ch. 6) / Skill Development (Ch. 8):** secondary task sources.
- **→ Knowledge Consolidation (Ch. 7):** the only exit path for findings.
- **→ Experiments:** the escalation target for inconclusive or context-dependent questions.

## Failure modes and limitations

- **Source laundering** — a tutorial summarizing docs cited as if authoritative. Mitigation: `source_tier` is recorded per finding, and per the governance proposal, provenance (who authored) decides tier, not polish.
- **Confirmation sourcing** — searching until one source agrees. `min_evidence` agreement rules and the mandatory `conflicts[]` field push against this; they cannot fully prevent it.
- **Research as procrastination** — unbounded reading with no closure; the time box exists for this.
- **Stale findings** — version-bound answers outlive their versions; consolidated entries inherit decay handling from Chapter 3.
- The hierarchy ranks *starting* trust, not truth: official docs can be wrong. Reproduction, where feasible, beats citation — but reproduction is an experiment, and its cost is why the hierarchy exists at all.

## Open questions

1. Should `min_evidence` defaults be standardized per question type (e.g. security questions require standards-tier), or set per task?
2. What is a sensible default time box, and does it vary by task origin? No data yet.
3. When the A/B/C evidence-grade proposal is ratified in governance, does `source_tier` get replaced by grades, or do both coexist?
4. How are parked questions revisited — a standing review in reflection sessions, or resurfaced only when the blocking task returns?
