# Volume 26 — Cognitive Architecture

| Field | Value |
|---|---|
| Status | Draft — design documentation, largely **proposal-level** (see per-chapter status notes) |
| Date | 2026-07-13 |
| Scope | The cognitive layer of DAEDALUS: how the system measures what it knows, decides what to learn, and turns learning into capability |

DAEDALUS is a modular engineering intelligence platform: **the architecture is the brain**; models, tools, and subsystems are replaceable. This volume documents the cognitive architecture — the subsystems and disciplines that make the platform *learn* rather than merely execute.

Nothing in this volume describes implemented, validated behavior unless explicitly marked. Per the knowledge quality rules, unmarked design choices here are **proposals** (validation status: `unverified` or `researched`), not facts.

## Chapters

| # | Chapter | One-line role |
|---|---|---|
| 01 | [Uncertainty Engine](01-uncertainty-engine.md) | Tracks confidence, evidence, unknowns, and risk for every claim and plan |
| 02 | [Self Evaluation](02-self-evaluation.md) | Compares predictions against outcomes after every significant task |
| 03 | [Confidence Estimation](03-confidence-estimation.md) | The rules for assigning and updating 0–100% confidence scores |
| 04 | [Learning Zones](04-learning-zones.md) | Classifies tasks as Comfort / Learning / Growth / Fear engineering states |
| 05 | [Growth Strategy](05-growth-strategy.md) | Allocates effort across zones so capability grows deliberately |
| 06 | [Dreaming & Reflection](06-dreaming-and-reflection.md) | Offline consolidation: replaying traces, generating hypotheses |
| 07 | [Knowledge Consolidation](07-knowledge-consolidation.md) | Turns experiment results into validated entries and `knowledge/INDEX.md` updates |
| 08 | [Engineering Skill Development](08-engineering-skill-development.md) | Maps validated knowledge onto the 11 engineering domains as skills |
| 09 | [Research Planning](09-research-planning.md) | Converts unknowns into research tasks with acceptable-evidence criteria |
| 10 | [Long-term Cognitive Evolution](10-long-term-cognitive-evolution.md) | How the whole loop compounds (and decays) over years |

## How the chapters map onto the growth pipeline

The DAEDALUS growth pipeline is:

```
Unknown → Research → Experiment → Validated Knowledge → Reusable Capability → Engineering Intelligence
```

Each stage transition is owned by specific chapters:

| Transition | Owning chapters | Mechanism |
|---|---|---|
| Unknown → Research | 01, 09 | The Uncertainty Engine flags unknown factors; Research Planning turns each into a research task — never into an assumption |
| Research → Experiment | 04, 05, 09 | Learning Zones decide whether experimentation is safe; Growth Strategy schedules it |
| Experiment → Validated Knowledge | 02, 03, 07 | Self Evaluation scores the outcome; Confidence Estimation updates the score; Knowledge Consolidation records the entry and updates `knowledge/INDEX.md` |
| Validated Knowledge → Reusable Capability | 07, 08 | Consolidated entries cluster into skills and register as capabilities |
| Reusable Capability → Engineering Intelligence | 06, 10 | Reflection finds cross-domain patterns; long-term evolution compounds them |

## How the chapters relate to each other

- **01 (Uncertainty Engine)** is the substrate: every other chapter reads or writes its records. It is also the name of a planned runtime subsystem being implemented alongside the planner core, task graph engine, validation engine, capability registry, and execution simulator.
- **03 (Confidence Estimation)** defines the *numbers* the Uncertainty Engine stores; **02 (Self Evaluation)** produces the *events* that trigger updates to those numbers.
- **04 (Learning Zones)** is a pure function of uncertainty state: given confidence and unknown factors for a task, it emits a zone. **05 (Growth Strategy)** is the policy layer above it.
- **06 (Dreaming & Reflection)** and **07 (Knowledge Consolidation)** are the two offline processes: reflection generates candidate insights and hypotheses; consolidation is the gated path by which anything becomes recorded knowledge.
- **09 (Research Planning)** is the mandatory front door for anything the system does not know; **08** and **10** describe what accumulates when the loop runs for a long time.

## Relationship to the rest of the repository

- `knowledge/` and `knowledge/INDEX.md` — the persistent store this volume's processes read and write. Validation statuses (`unverified` / `researched` / `experimented` / `validated`) and confidence (0–100%) are defined there and reused unchanged here.
- `experiments/` — where Learning-zone work produces falsifiable results (`templates/experiment.md`).
- `templates/knowledge-entry.md` — the record format Knowledge Consolidation targets.
- `.cursor/rules/daedalus.mdc` — the operating rules; this volume elaborates them, it does not override them.
- `DAEDALUS_GOVERNANCE.md` — the governance canon. Where this volume cites governance items marked **⚠ PROPOSED** there (e.g. evidence grades A/B/C), they remain proposals here too.

## Reading order

Read 01 → 03 → 04 first (the measurement core), then 02 → 07 (the feedback loop), then 05 → 09 (the planning layer), and finally 06 → 08 → 10 (the long-horizon layer).
