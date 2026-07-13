# Chapter 8 — Engineering Skill Development

| Field | Value |
|---|---|
| Status | Proposal |
| Validation status of this design | `unverified` |
| Related chapters | 05 Growth Strategy, 07 Knowledge Consolidation, 10 Long-term Cognitive Evolution |

## Purpose

Engineering Skill Development defines how validated knowledge becomes *skill* — the demonstrated, repeatable ability to design, analyze, build, and improve systems in a domain. Knowledge entries are the atoms; skills are the molecules. This chapter ties the cognitive loop to the eleven engineering domains in `knowledge/` and gives Growth Strategy (Ch. 5) its domain-balance signal.

The distinction matters because the repo's stated objective is capability, not memorization: a domain full of `validated` entries that have never been composed into real work is a library, not a skill.

## Core concepts

- **The 11 domains** — as defined in `README.md` and `knowledge/`: system design; algorithms and data structures; API design; API security; CI/CD engineering; containers and orchestration; caching systems; messaging systems; performance engineering; AI system performance analysis; RAG systems. Each domain README carries a knowledge-area checklist and domain-specific quality rules (e.g. every algorithm records complexity and limitations; every cache decision analyzes consistency impact and failure behavior).
- **Skill** — a domain capability evidenced by: (a) the relevant checklist areas covered by entries at `experimented` or better, and (b) at least one successfully evaluated task that *used* those entries together. Definition (b) is what separates skill from stored knowledge.
- **Skill level** — a per-domain maturity state (proposal below).
- **Skill matrix** — the per-domain dashboard Growth Strategy reads.
- **Cross-domain skill** — competence that only exists at intersections (e.g. caching × messaging for cache invalidation via events). Cross-domain links are recorded through the "related concepts" field of entries; intersections with many links but no validated entries are prime Growth-zone targets.

## How it works — proposed skill model

### Skill levels per domain

| Level | Criteria (all required) |
|---|---|
| **0 — Unopened** | No entries beyond `unverified` in the domain |
| **1 — Studying** | ≥1 `researched` entry; checklist coverage begun |
| **2 — Practicing** | ≥1 `experimented` entry; at least one experiment in `experiments/` targets this domain |
| **3 — Working** | ≥25% of the domain checklist at `experimented`+; ≥1 evaluated task (Ch. 2) that composed ≥2 entries from this domain successfully |
| **4 — Fluent** | ≥60% checklist at `experimented`+, core areas `validated`; Comfort-zone surprise rate for this domain's tasks at or below the system average |
| **5 — Extending** | Fluent, plus the system generates novel validated entries in this domain from its own reflection/hypothesis loop (Ch. 6) |

Percentages are proposals; the load-bearing idea is that levels 3+ require *evaluated use*, not entry counts alone.

### Skill matrix record (proposal)

Per domain: `{domain, level, checklist_coverage: {unverified, researched, experimented, validated counts}, evaluated_uses, last_used, surprise_rate, decayed_entries}`.

`last_used` matters: a domain unused for a long period should have its level reviewed downward alongside confidence decay (Ch. 3) — skill atrophies like knowledge does.

### Development loop per domain

1. Growth Strategy selects a domain needing investment (imbalance, decay, or unblocking value).
2. Open checklist areas become research tasks (Ch. 9) → entries (`researched`).
3. Learning-zone experiments push entries to `experimented`/`validated` (Ch. 7).
4. A Growth-zone task deliberately composes the new entries into real work; its evaluation (Ch. 2) is the evidence for level promotion.
5. The skill matrix updates; reflection (Ch. 6) looks for cross-domain patterns.

## Interfaces

- **← Knowledge Consolidation (Ch. 7):** entry statuses and checklist coverage feed the matrix.
- **← Self Evaluation (Ch. 2):** evaluated uses and per-domain surprise rates.
- **→ Growth Strategy (Ch. 5):** the matrix is the domain-balance input to portfolio decisions.
- **→ Long-term Cognitive Evolution (Ch. 10):** skill-level history over time is a primary long-horizon metric.
- **→ Capability registry:** intended mapping — matrix levels justify which capabilities the registry may advertise. Contract owned by the concurrent implementation; open question.

## Failure modes and limitations

- **Checklist-driven hollowness** — optimizing coverage percentages with shallow entries. The evaluated-use requirement at levels 3+ is the structural counterweight.
- **Domain silos** — eleven independently deep domains with no cross-domain composition; tracked poorly by per-domain levels, which is why cross-domain links are called out explicitly.
- **Static domain list** — the 11 domains are the current decomposition, not a law of nature. Adding/splitting domains is a governance decision, out of scope here.
- **Level fetishism** — levels are a dashboard, not a goal. Any pressure to "reach level 4" without evaluated use inverts the purpose of the model.

## Open questions

1. Are the coverage thresholds (25%/60%) meaningful before any domain has real data? They should be re-derived after the first domain reaches level 3.
2. Should cross-domain skills get their own matrix rows, or remain implicit in entry links?
3. Does `last_used` decay warrant automatic level demotion or only a review flag?
4. How does the skill matrix relate formally to the capability registry — one-way justification, or bidirectional sync?
