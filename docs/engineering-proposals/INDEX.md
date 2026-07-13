# Engineering Proposals — Master Ledger

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Phase | 7 — Engineering Application |
| Rule | Status `proposed` only — **zero auto-implementation** |
| Templates | [`templates/engineering-proposal.md`](../../templates/engineering-proposal.md), [`templates/research-note.md`](../../templates/research-note.md) |
| Research notes | [`../research-notes/`](../research-notes/) |
| Assessment | [`../assessment/2026-07-13-phase7-engineering-application.md`](../assessment/2026-07-13-phase7-engineering-application.md) |
| Module 01 lesson impact | [`../assessment/2026-07-13-module-01-lesson-impact-analysis.md`](../assessment/2026-07-13-module-01-lesson-impact-analysis.md) — **0 new EPs**; EP-009/010/011 retained under Curriculum Policy v2 |

## Decision gate (reminder)

Promote knowledge → Engineering Proposal only when **all** hold: evidence sufficient · improvement measurable · benefit ≥ cost. Otherwise → Research Note.

## Proposals (`proposed` — not implemented)

| ID | Title | Priority | Cost | Subsystems | Status |
|---|---|---|---|---|---|
| [EP-001](EP-2026-07-13-001-wall-shell-layouts.md) | Productize continuous wall shell in villa/duplex layouts | **P0** | M | Tool Adapters, Execution, Validation | **implemented** |
| [EP-002](EP-2026-07-13-002-fail-closed-visual-qa.md) | Fail-closed architect visual QA (no inventory-only PASS) | **P0** | M | Validation, Observability, Testing | **implemented** |
| [EP-003](EP-2026-07-13-003-plan-mesh-dimension-audit.md) | Plan↔mesh dimension audit (±1 cm) | **P0** | S–M | Validation, Contracts, Tool Adapters | **implemented** |
| [EP-004](EP-2026-07-13-004-circulation-path-probe.md) | Wire circulation path probe into observed validation | **P1** | M | Validation, Execution, Tool Adapters | proposed |
| [EP-005](EP-2026-07-13-005-mid-landing-validation-gate.md) | Validate mid-landing / max-12 outside adapter alone | **P1** | S | Validation, Contracts, Tool Adapters | proposed |
| [EP-006](EP-2026-07-13-006-plan-section-render.md) | Architectural plan render = horizontal section (~1.2 m AFF) | **P1** | M | Observability, Validation, Tool Adapters | proposed |
| [EP-007](EP-2026-07-13-007-story-scoped-walls.md) | Story-scoped partitions + walls on slab top | **P1** | M | Execution, Planner, Tool Adapters | proposed |
| [EP-008](EP-2026-07-13-008-knowledge-graph-validator.md) | Wire graph validator into CI + link Phase 7 registry | **P2** | S | Knowledge, Testing, DX | proposed |
| [EP-009](EP-2026-07-13-009-datablock-share-guard.md) | Datablock share guard before unique mesh ops | **P2** | S | Tool Adapters, Execution, Validation, Contracts, Observability | proposed — retained (01.01 impact) |
| [EP-010](EP-2026-07-13-010-dna-idproperty-honesty.md) | DNA vs IDProperty honesty in adapter docs | **P2** | S | Knowledge, Tool Adapters, DX | proposed — retained/normalized (01.02 impact) |
| [EP-011](EP-2026-07-13-011-module-01-completion-before-m02.md) | Enforce Module 01 completion before Module 02 | **P1** | S | Knowledge, Architecture, DX, Testing | proposed — Curriculum Policy v2 |

**Proposal count: 11** (Module 01 impact analysis added **0** new EPs)

## Research notes (not proposals)

| ID | Title | Why deferred |
|---|---|---|
| [RN-001](../research-notes/RN-2026-07-13-001-mabhath03-egress-tables.md) | مبحث ۳ travel-distance / occupant-load automation | Official tables not extracted; false-compliance risk |
| [RN-002](../research-notes/RN-2026-07-13-002-neufert-planner-constraints.md) | Neufert page tables as planner hard constraints | 55% ledger; CF-03; experiment deferred |
| [RN-003](../research-notes/RN-2026-07-13-003-mabhath04-max12-portal.md) | Official مبحث ۴ portal confirmation of max-12 | ST-RT-02 open; educational gate already in EP-005 |
| [RN-004](../research-notes/RN-2026-07-13-004-level100-performance-sim.md) | Level-100 smoke / egress performance simulation | Aspirational; villa/duplex architect PASS first |

**Research-note count: 4**

## Top P0 / P1 (implementation order suggestion — when directed)

1. **P0** EP-002 honesty gate (stop false PASS)
2. **P0** EP-001 wall shell in layouts
3. **P0** EP-003 plan↔mesh ±1 cm
4. **P1** EP-007 story-scoped walls
5. **P1** EP-004 circulation probe
6. **P1** EP-005 mid-landing validation
7. **P1** EP-006 plan section render
8. **P2** EP-008 graph CI + registry link

## Confirmation

**P0 EP-001 / EP-002 / EP-003 implemented** under 2026-07-13 engineering directive (Decision Log ED-2026-07-13-004). Remaining rows stay `proposed` until directed. Cognition JSON proposals remain the machine contract.
