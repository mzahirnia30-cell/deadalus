# Chapter 7 — Knowledge Consolidation

| Field | Value |
|---|---|
| Status | Proposal, but grounded: this chapter mostly formalizes steps 4–6 of the learning cycle already mandated by `.cursor/rules/daedalus.mdc` |
| Validation status of this design | mixed — the ledger workflow is existing repo law; the gate checklist below is `unverified` proposal |
| Related chapters | 02 Self Evaluation, 03 Confidence Estimation, 06 Dreaming & Reflection, 08 Engineering Skill Development |

## Purpose

Knowledge Consolidation is the gated process by which raw learning — experiment results, research findings, reflection outputs — becomes durable, trusted knowledge: a structured entry in `knowledge/<domain>/`, a confidence update, and a row in `knowledge/INDEX.md`. It is the single write-path to the knowledge base. Everything upstream (evaluation, reflection, research) produces *candidates*; only consolidation produces *records*.

This matters because the knowledge base is only useful if its statuses are trustworthy. One `validated` entry that wasn't actually validated poisons every plan that relies on it.

## Core concepts

- **Consolidation candidate** — a completed experiment, a finished research task, or a reflection output proposing a knowledge change.
- **The gate** — a checklist a candidate must pass before writing. The gate enforces the repo's knowledge quality rules mechanically rather than by good intentions.
- **Status promotion** — moving an entry along `unverified → researched → experimented → validated`. Promotions are earned by specific artifacts; demotions (on disconfirming evidence or decay) follow the same path in reverse and are equally legitimate.
- **Ledger integrity** — `knowledge/INDEX.md` and the entries must never disagree. The ledger is updated in the same consolidation act as the entry.

## How it works

### Promotion requirements (from repo rules, made explicit)

| Target status | Required artifacts |
|---|---|
| `researched` | Credible sources recorded in the entry (priority: official docs, standards, peer-reviewed research, validated open source — per Ch. 9); date and source fields filled |
| `experimented` | An experiment folder in `experiments/` using `templates/experiment.md`, with method, environment, and recorded results — including negative/inconclusive ones |
| `validated` | The experiment confirmed the hypothesis; "Lessons learned" updated; limitations recorded; confidence updated per Ch. 3 caps. For performance claims: before AND after measurements with environment and metrics |

### The gate checklist (proposal)

Before writing, verify:

1. **Template completeness** — all `templates/knowledge-entry.md` fields present: source, date, confidence, validation status, examples, limitations, related concepts.
2. **Claim–evidence fit** — the experiment's hypothesis actually bears on the claim being promoted (anti-gaming check from Ch. 3).
3. **Confidence within cap** — score respects the Chapter 3 cap for the target status.
4. **Scope honesty** — limitations state what the evidence does *not* cover (environment, versions, scale).
5. **Negative results kept** — a rejected hypothesis is recorded with status `experimented`, lessons captured; it is knowledge, not waste.
6. **Cross-references** — related entries linked; if the result contradicts an existing entry, that entry gets a review flag in the same act (contradictions must never coexist silently).
7. **Ledger update** — `knowledge/INDEX.md` row added/updated: entry, domain, confidence, status, experiment link, last-updated date.

### Consolidation of reflection outputs

Reflection outputs (Ch. 6) arrive as `unverified` pattern candidates. Consolidation may record them **only** as `unverified` entries or as open research/experiment tasks — never at a higher status. This is the structural guarantee that reflection cannot mint facts.

### Emitted events

Each consolidation emits update events to the Uncertainty Engine (Ch. 1) for every entry touched, and refreshes the skill matrix inputs (Ch. 8).

## Interfaces

- **← Self Evaluation (Ch. 2) / experiments:** primary candidate source.
- **← Dreaming & Reflection (Ch. 6):** secondary candidate source, capped at `unverified`.
- **← Research Planning (Ch. 9):** research findings consolidate as `researched` entries.
- **→ Confidence Estimation (Ch. 3):** applies its caps and update rules at write time.
- **→ Engineering Skill Development (Ch. 8):** consolidated entries are the raw material of the skill matrix.
- **→ `knowledge/INDEX.md`:** the ledger this process keeps truthful.

## Failure modes and limitations

- **Consolidation debt** — experiments pile up unconsolidated; results go stale and context is lost. Tracked as a Growth Strategy constraint (Ch. 5).
- **Rubber-stamp gating** — the checklist is performed but not meant. Partial mitigation: gate items demand linkable artifacts (an experiment folder either exists or it doesn't), minimizing judgment-only checks.
- **Ledger drift** — entries edited without ledger updates. Mitigation is procedural now (same-act rule); an automated consistency check between `knowledge/` and `INDEX.md` is an obvious future tool, currently a proposal.
- **Duplicate entries** — the same concept consolidated twice under different names; the related-concepts check reduces but cannot eliminate this without tooling.

## Open questions

1. Should consolidation be automated (a runtime subsystem writing markdown), manual, or a checked manual process (human writes, tool verifies the gate)? Current repo practice is manual.
2. How are conflicting experiment results for the same claim recorded — competing entries, or one entry with an explicit conflict section?
3. Is there a size threshold below which a finding is a note on an existing entry rather than a new entry?
4. Should the ledger track consolidation dates separately from last-updated, to make consolidation debt measurable from `INDEX.md` alone?
