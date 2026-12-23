---
name: design-form-finding-prep
description: >-
  Prepares agents for future complex/freeform architecture using curves,
  subdivision surfaces, NURBS/curve-to-mesh awareness, and reference geometry.
  Foundation toward Zaha-like freeform later — does NOT claim Zaha/Hadid or Burj
  capability is done. Use when studying organic massing prep after Phase 1 box
  architecture is solid.
---

# Design — Form-Finding Prep (Freeform Foundation)

**Phase:** 2 (preparatory) — **not** Phase 3 advanced freeform delivery.

**Knowledge:** `knowledge/13-blender-modeling/curve-to-mesh.md`, `massing-modifiers.md` (Subdivision Surface), `mesh-edit-operations.md` (loop cuts / supporting edges)  
**Status honesty:** Curves = **researched** (not fully experimented in 2026-07-13 shapes run). Subsurf = researched/partial. Adapter has **no** curve ops yet.

## Purpose

Build the **software and modeling base** so that later, if given a Zaha Hadid–like freeform brief, DAEDALUS can approach it. This skill teaches prerequisites and boundaries only.

## What this skill claims

- Awareness of curves, bevelled curves → mesh, Subsurf control, reference geometry.
- How these differ from cube massing.
- How to experiment safely **outside** the adapter until ADR extends it.

## What this skill does NOT claim

- ❌ “DAEDALUS can design Zaha Hadid buildings now”
- ❌ Burj Khalifa or iconic freeform project delivery
- ❌ Production GoalExecution curve/NURBS pipeline
- ❌ Structural engineering of shell/freeform roofs

Those belong to a **future Phase 3** after experiments validate curve/subdiv workflows and adapter/ADR work lands.

## Prerequisites (must be true before freeform experiments)

```
- [ ] design-blender-fundamentals (Apply Scale habit)
- [ ] design-mesh-create-edit (clean topology, loop cuts)
- [ ] design-modifiers-massing (Subsurf with supporting edges; no accidental blobs)
- [ ] design-daedalus-blender-adapter QA (readable architecture on box buildings)
- [ ] At least Stage 1 villa-quality box architecture succeeded
```

If box architecture still ships floating roofs / fake stairs / unapplied scale, **do not** start freeform.

## Procedure — reference geometry

1. Collect orthographic references / massing diagrams (legal sources only).
2. Import or block **reference empties / images / blocking meshes** at correct scale.
3. Keep references non-render or on a locked collection.
4. Match overall bounding box to meters before refining.

## Procedure — curves awareness

1. Add Bezier/Path for centerlines (rails, ribbons, façade fillets).
2. Geometry panel: Extrude / Bevel (Round, Object, Profile).
3. Bevel Object should lie in local XY of the bevel curve.
4. Convert: Object → Convert → Mesh (`bpy.ops.object.convert(target='MESH')`).
5. Apply Scale; clean topology; then Solidify/Boolean as needed.

Geometry Nodes Curve to Mesh is an alternative when procedural profiles matter.

## Procedure — subdivision surfaces (controlled)

1. Start from **quad-dominant** cage with intended creases/loops.
2. Add Subsurf levels 1–2 for viewport.
3. Supporting edge loops keep hard architectural edges where needed.
4. Never use Subsurf alone on a default cube as “parametric architecture”.

## Procedure — experiment vs product

| Path | Allowed now | Forbidden now |
|---|---|---|
| Standalone `experiments/…` Blender script | Yes — prove curve→mesh / subdiv | Claiming adapter support |
| GoalExecution new action_type | Only after ADR + translator | Silent schema widen |
| Client freeform delivery | Phase 3 later | “Zaha done” language |

## Staged readiness (Zaha-form)

| Stage | Name | State |
|---|---|---|
| A | Phase 1 software base | Skills 1–5 — **required** |
| B | Phase 2 architecture + this prep | Box buildings + awareness — **this skill** |
| C | Phase 3 advanced freeform (future) | Curve/subdiv productization, form-finding ops, validation — **not done** |

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| “We can do Zaha now” after reading this skill | Overclaim | State prep only; list missing Phase 3 |
| Subsurf blob as landmark design | Unreadable / unbuildable cue | Cage + loops + references |
| Skipping Apply Scale on converted curves | Modifier hell | Fundamentals skill |
| Widening adapter for curves in-chat | Process violation | Experiment → ADR |

## Related skills

- Required base: Phase 1 set + `design-orchestration`
- Architecture craft: villa/stairs/doors skills (keep freeform honest against readable box QA)
