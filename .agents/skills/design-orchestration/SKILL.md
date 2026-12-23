---
name: design-orchestration
description: >-
  Coordinates multi-agent DAEDALUS design work by assigning Phase 1–2 Codex
  design skills to parallel agents without conflicting writes. Use when splitting
  massing, materials, stairs, fenestration, or detailing across agents, or when
  choosing skill reading order.
---

# Design — Multi-Agent Orchestration

**Role:** Capability routing only — not a new governance framework. Constitution / ADR process unchanged.

**Knowledge writes:** Also load `.cursor/skills/daedalus-knowledge-lifecycle/SKILL.md` — never skip Cross-Reference / Peer Consistency / Graph Update; never auto-apply Engineering Proposals.

## Reading order (single agent, full craft)

### Phase 1 — software base (mandatory first)

1. `.cursor/skills/design-blender-fundamentals/SKILL.md`
2. `.cursor/skills/design-mesh-create-edit/SKILL.md`
3. `.cursor/skills/design-modifiers-massing/SKILL.md`
4. `.cursor/skills/design-materials-basics/SKILL.md`
5. `.cursor/skills/design-daedalus-blender-adapter/SKILL.md`

### Phase 2 — architecture (after Phase 1 exists)

6. `.cursor/skills/design-doors-windows-assemblies/SKILL.md`
7. `.cursor/skills/design-stairs-landings-guards/SKILL.md`
8. `.cursor/skills/design-villa-to-lowrise-plans/SKILL.md`
9. `.cursor/skills/design-building-elements-details/SKILL.md`
10. `.cursor/skills/design-architect-visual-qa/SKILL.md` — **mandatory before success claims**
11. `.cursor/skills/design-form-finding-prep/SKILL.md` (prep only — not Zaha delivery)

### Phase 2b — architectural drawing set (sheets)

Load **after** Phase 1 exists. Router first, then only the sheet you are drawing. Do not binge all five plus Street Eye.

12. `.cursor/skills/design-architecture-drawing-set/SKILL.md` — S0–S7 catalog; required سایت+پلان+برش+نما
13. `.cursor/skills/design-site-plan/SKILL.md`
14. `.cursor/skills/design-floor-plan/SKILL.md` — design literacy; then skill 8 to execute
15. `.cursor/skills/design-building-section/SKILL.md`
16. `.cursor/skills/design-facade-elevation/SKILL.md` — then `street-eye-professor-facade-critique`

Canon: `knowledge/04-architecture/architecture-drawing-set-skills.md` · assessment `docs/assessment/2026-08-19-architecture-drawing-set-skills.md`

Always load this orchestration skill when **two or more** design agents run.

## Parallel agent matrix

| Agent role | Load skills | Owns writes | Must not touch |
|---|---|---|---|
| **Massing lead** | fundamentals, mesh-create-edit, modifiers-massing, adapter | Shell/walls/floors/roof meshes; scene-plan massing ops; `experiments/<run>/` massing scripts | Stair assembly params; material palette ownership; detail prose in knowledge/ |
| **Materials agent** | materials-basics, adapter | Material slots / `assign_material` ops; palette constants in run folder | Topology edits; boolean cutters; stair geometry |
| **Fenestration agent** | doors-windows-assemblies, materials-basics, adapter | Door/window assemblies; opening cutters for D/W only | Stair flights; primary floor plates |
| **Stairs agent** | stairs-landings-guards, adapter, (details if parapet) | `create_stair_flight`; landings; rails; mezzanine edge guards | Façade fenestration; unrelated villa rooms |
| **Plans composer** | villa-to-lowrise-plans, adapter, (+ doors/stairs as reviewers) | Layout composer steps; room naming; overall plan.json / goal.json | Parallel edits to same object names |
| **Site** | site-plan, drawing-set | Lot, north, setbacks, outdoor rooms | Interior partitions |
| **Section cutter** | building-section, stairs | Vertical cut; FFL / roof | Street facade rhythm |
| **Elevation** | facade-elevation, facade-critique | Orthographic faces | Plan furniture dump |
| **Details reviewer** | building-elements-details, adapter QA | Validation notes; checklist JSON; knowledge citations | Inventing new adapter ops; rewriting meshes without lead |
| **Freeform prep** | form-finding-prep + Phase 1 | Isolated `experiments/…` curve/subdiv proofs | Claiming product freeform; production GoalExecution curves |

## Conflict avoidance rules

1. **One writer per object name.** Publish a shared `object_ownership.json` (or plan comments) listing prefixes: `Wall_*`, `Stair_*`, `Door_*`, `Win_*`, `Mat_*`.
2. **Single blend session owner.** Only massing lead (or designated integrator) runs Blender save on the shared `.blend`; others submit ops patches or separate blend fragments to merge.
3. **No parallel translator/SUPPORTED edits.** Adapter code changes are serial + ADR — never two agents widen schema together.
4. **Knowledge entries:** one agent per file; others leave review comments in the experiment README.
5. **Integrator pass last:** runs `design-daedalus-blender-adapter` QA gates (scale, clipping, readable architecture, no fake stringers, no floating roofs).

## Suggested parallel waves

**Wave A (Phase 1 proofs):** Agent M = mesh+modifiers experiment; Agent Mat = materials on static cubes — different object names.

**Wave B (Stage 1 villa):** Massing lead builds shell → Fenestration + Materials in parallel on named openings → Stairs if 2F → Details reviewer checklist → Integrator QA.

**Wave C (freeform prep only):** One agent only, isolated experiment folder; no production layout composers.

## Handoff template

```markdown
## Design handoff
- Goal / experiment path:
- Blend / plan path:
- Objects I created (prefix list):
- Objects I must not edit:
- Skills I loaded:
- QA status: scale / clipping / readable (pass|fail + notes)
- Blockers for integrator:
```

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| All agents load every skill | Context bloat + write fights | Matrix above |
| Two agents edit same stair | Clipping / lost rails | Stairs agent exclusive |
| Parallel “quick” adapter patches | Schema chaos | Serial ADR |
| Skipping Phase 1 for freeform agent | Scale/topology failures | Enforce prerequisites |

## Related

- Assessment: `docs/assessment/2026-07-13-design-skills-phase1-phase2.md`
- Drawing set (Phase 2b): `docs/assessment/2026-08-19-architecture-drawing-set-skills.md`
- Knowledge ledger: `knowledge/INDEX.md`
