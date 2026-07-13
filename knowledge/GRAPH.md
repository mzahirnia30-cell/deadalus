# DAEDALUS Knowledge Graph (Phase 6)

**Master pointer.** Nodes = INDEX entries (plus skills / cognition modules as *implementation* nodes).  
**Do not invent topics** — only domains and entries already present under `knowledge/`, `.cursor/skills/`, and `cognition/`.

**Lifecycle:** Graph Update is a **mandatory** stage of the [Knowledge Engineering Lifecycle](../docs/process/knowledge-engineering-lifecycle.md) (after Verified Knowledge; conflicts → dual hypotheses per [CONFLICTS.md](CONFLICTS.md)). Engineering changes go through [Phase 7 proposals](../docs/process/engineering-proposals-phase7.md) — never auto-applied.

**Learning Constitution:** Never treat topics as isolated — maintain this graph. Canon: [`docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md`](../docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md) ([ADR-0024](../docs/adr/ADR-0024-learning-constitution.md)).

| Artifact | Path |
|---|---|
| This overview | `knowledge/GRAPH.md` |
| Learning Constitution | [`../docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md`](../docs/governance/DAEDALUS-LEARNING-CONSTITUTION.md) |
| Edge inventory | [`graph/edges.md`](graph/edges.md) |
| Domain RELATED hubs | `knowledge/<domain>/RELATED.md` |
| Open conflicts | [`CONFLICTS.md`](CONFLICTS.md) |
| Node template (future entries) | [`../templates/knowledge-graph-node.md`](../templates/knowledge-graph-node.md) |
| Orphan / link validator | [`../scripts/validate_knowledge_graph.py`](../scripts/validate_knowledge_graph.py) |
| Ledger | [`INDEX.md`](INDEX.md) |
| Lifecycle process | [`../docs/process/knowledge-engineering-lifecycle.md`](../docs/process/knowledge-engineering-lifecycle.md) |
| Knowledge states | [`../docs/process/knowledge-states.md`](../docs/process/knowledge-states.md) |
| Knowledge state validator | [`../scripts/validate_knowledge_states.py`](../scripts/validate_knowledge_states.py) |
| Agent skill | [`.cursor/skills/daedalus-knowledge-lifecycle/SKILL.md`](../.cursor/skills/daedalus-knowledge-lifecycle/SKILL.md) |
| Phase 7 proposals ledger | [`../docs/engineering-proposals/INDEX.md`](../docs/engineering-proposals/INDEX.md) |
| Phase 7 research notes | [`../docs/research-notes/`](../docs/research-notes/) |
| Phase 7 process stub | [`../docs/process/engineering-proposals-phase7.md`](../docs/process/engineering-proposals-phase7.md) |
| Traceability + curriculum versioning | [`../docs/process/traceability/README.md`](../docs/process/traceability/README.md) |
| Lesson traceability validator | [`../scripts/validate_lesson_traceability.py`](../scripts/validate_lesson_traceability.py) |
| Change impact stub | [`../scripts/change_impact_report.py`](../scripts/change_impact_report.py) |

## Edge types (canonical)

| Type | Meaning |
|---|---|
| `depends_on` | A requires B to be understood / applied correctly |
| `reinforces` | A and B support the same mechanism from different angles |
| `conflicts` | Apparent or real contradiction — **do not auto-resolve**; see CONFLICTS.md |
| `prerequisite_missing` | A needs a concept not yet in the ledger (named gap only) |
| `implements` | Code / skill / experiment implements knowledge A |
| `future` | Explicit next topic (already planned; not a binge list) |

## Inventory — domains present (01–18+)

| Domain folder | Entries in INDEX? | Notes |
|---|---|---|
| `01-system-design` | Yes (1) | Layered plan validation |
| `02-algorithms-and-data-structures` | No | Stub README only |
| `03-api-design` | No | Stub |
| `04-api-security` | No | Stub |
| `04-architecture` | Yes (3) | Massing / streets (Phase 5) |
| `05-ci-cd` … `11-rag-systems` | No | Stub READMEs only |
| `12-industrial-design` | Yes | Doors / windows / glass / frames |
| `13-blender-modeling` | Yes | Mesh, walls, adapter |
| `13-building-design` | Yes | Villa → tower curriculum |
| `14-stair-design` | Yes | Stairs / پاگرد / نرده |
| `15-building-elements-details` | Yes | عناصر و جزئیات |
| `16-mezzanine-half-floor` | Yes | نیم‌طبقه |
| `17-neufert-and-entry` | Yes | Neufert method + پیش‌ورودی |
| `18-mabahhes-melli` | Yes | مباحث ۱–۴ + code→3D; **۵+ not started** |
| `19-blender-academy` | Yes (curriculum + M01 + M02) | M01+M02 **VERIFIED** · Gates **READY**; Module 03 **LOCKED** (STOP) |

## Inventory — skills (implementation nodes)

| Skill | Implements / relates |
|---|---|
| `design-blender-fundamentals` | Blender Edit Mode / scale bake |
| `design-mesh-create-edit` | Mesh edit ops |
| `design-modifiers-massing` | Massing modifiers |
| `design-materials-basics` | Materials systems |
| `design-doors-windows-assemblies` | Domains 12 + 15 junctions |
| `design-stairs-landings-guards` | Domain 14 |
| `design-building-elements-details` | Domain 15 |
| `design-villa-to-lowrise-plans` | Domain 13-building |
| `design-daedalus-blender-adapter` | Adapter mapping |
| `design-architect-visual-qa` | Wall continuity + PNG self-check |
| `design-form-finding-prep` | Curve-to-mesh (future freeform) |
| `design-orchestration` | Multi-skill coordination |
| `daedalus-knowledge-lifecycle` | Full Research→…→Graph Update pipeline (mandatory Cross-Ref / Peer / Graph) |

## Inventory — cognition / experience (Phase 3)

| Module | Graph role |
|---|---|
| `cognition/knowledge/consolidation.py` | Promotion path: observation → … → capability |
| Knowledge ledger statuses in INDEX | Human-facing parallel of promotion states |
| Experiments under `experiments/` | Evidence nodes via `implements` |

**Reinforcing:** Phase 3 consolidation rules ↔ INDEX validation statuses (`unverified`…`validated`) ↔ experiment READMEs. Promotion without evidence is forbidden in both layers.

## Cross-link clusters (must keep attached)

### A — مباحث ۱–۴ ↔ stairs / پیش‌ورودی / villa / fire egress / 3D

```
mabhath-01-taarif
  → future: mabhath-02
mabhath-02-nezamat-edari
  → future: mabhath-03; reinforces: plan-validation (role separation)
mabhath-03-hefazat-hariq
  → depends_on: mabhath-01; reinforces: landings-pagard, rise-going (egress)
  → conflicts: CF-02 (IBC vs مبحث stair geometry ownership)
mabhath-04-elzamat-omumi
  → depends_on: mabhath-01; reinforces: villa, پیش‌ورودی, پاگرد, mezzanine clear heights
  → conflicts: CF-01, CF-02, CF-03, CF-04
from-code-to-3d-zero-to-100
  → implements via: Blender adapter + visual QA + GoalExecution
  → future: مبحث ۵ only (not binge)
```

### B — Neufert ↔ مبحث ۴ dimensions

```
neufert-learning-method → reinforces: entrance-regulations-criteria
villa-pishvorudi-entrance → depends_on: mabhath-04 (geometry); reinforces: villa-single-family
neufert-entrance-dimensions → conflicts: CF-03 (unverified Neufert tables vs Iranian secondary minima)
```

### C — Blender modeling ↔ wall continuity ↔ visual QA

```
wall-continuity-shell ↔ wall-junctions ↔ extra-volumes-hygiene
  → implements: design-architect-visual-qa, design-daedalus-blender-adapter
  → reinforces: villa / duplex experiments
```

### D — Industrial doors/windows ↔ villa fenestration

```
door-design / window-design
  → reinforces: door-window-wall-junctions, villa-single-family
  → implements: design-doors-windows-assemblies, ADR-0020
```

### E — Phase 3 cognition ↔ knowledge promotion

```
KnowledgeConsolidationPipeline.next_state
  ↔ INDEX validation statuses
  ↔ experiment evidence required before "validated"
```

### F — Blender Academy (domain 19)

```
19-blender-academy/CURRICULUM.md
  → depends_on target for: module-01/README
  → reinforces: 13-blender-modeling (adapter + Edit Mode)
  → future: Module 03 only after explicit unlock mission (M02 Gate READY but STOP forbids binge)
module-01 topics:
  01.01–01.09 — VERIFIED (labs Blender 5.1.2)
Gate 2026-07-13: READY · Module Status VERIFIED (not MASTERED) · Peer PASS WITH LIMITATIONS
  → docs/assessment/2026-07-13-module-01-gate-review.md · module-02 gate READY likewise
  → module-01/GATE-REVIEW/ · Decision Log ED-2026-07-13-001
  → Curriculum Policy v2: unlock on all lessons VERIFIED + Gate PASS (MASTERED never blocks)
  → Module 03 LOCKED by mission STOP (not by missing Gate)
  → Understanding Evidence: rephrasing ≠ understanding
```

## How future topics must attach

1. Create entry with [`templates/knowledge-entry.md`](../templates/knowledge-entry.md) **and** fill [`templates/knowledge-graph-node.md`](../templates/knowledge-graph-node.md) relationship block (or equivalent front-matter in the entry).
2. Register in `INDEX.md`.
3. Add ≥1 edge of each needed type in `graph/edges.md` (at least `depends_on` or `reinforces`, plus `future` if sequenced).
4. Update the domain `RELATED.md`.
5. If a contradiction appears vs existing nodes → **new row in CONFLICTS.md**, status `open` — never silent overwrite.
6. Run `python scripts/validate_knowledge_graph.py`.

## Phase 7 — engineering edges (documentation only)

Proposals are **not** implementation nodes. They `future`-attach to existing knowledge / skills until an explicit engineering directive lands.

| Proposal | Attaches to cluster |
|---|---|
| EP-001 wall shell layouts | C — wall continuity ↔ visual QA |
| EP-002 fail-closed visual QA | C + architect visual QA skill |
| EP-003 plan↔mesh audit | C + code→3D Level 60 |
| EP-004 circulation probe | C + مبحث ۳ path *mechanism* (not tables; see RN-001) |
| EP-005 mid-landing validation | A — stairs / مبحث ۴ educational max-12 |
| EP-006 plan section render | C + jury W9 |
| EP-007 story-scoped walls | C + jury W1/W5 |
| EP-008 graph CI + proposal registry link | Phase 6 artifacts exist; CI/enforcement + process stub TBD remaining |
| EP-009 datablock share guard | F — 01.01 + adapter carve paths |
| EP-010 DNA vs IDProperty honesty | F — 01.02 docs-only |
| EP-011 Module 01 completion before M02 | F — satisfied historically; M01+M02 Gates READY (2026-07-13); EP remains non-auto-applied |

## Confidence (graph itself)

| Claim | Confidence | Status |
|---|---|---|
| Inventory matches folders + INDEX (2026-07-13) | 90% | researched |
| Edge list covers major cross-domain links in mandate | 85% | researched |
| Edge list is complete for every pairwise relation | 55% | unverified — grow with new entries |
| Conflicts list is exhaustive of all latent contradictions | 50% | unverified — add as found |
| Phase 6 artifacts on disk (CONFLICTS / RELATED / validator) | 90% | researched |
| Validator enforced in CI + Phase 7 registry wired in process stub | 40% | unverified — **EP-008 proposed, not implemented** |
