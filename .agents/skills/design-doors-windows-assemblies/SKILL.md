---
name: design-doors-windows-assemblies
description: >-
  Builds readable door and window assemblies (doorsets/fenestration) in DAEDALUS
  Blender — frames, leaves, glass, sills, thresholds — not painted openings. Use
  when creating or reviewing doors, windows, wall junctions, or create_door_assembly
  / create_window_assembly GoalExecution actions.
---

# Design — Doors & Windows Assemblies

**Phase:** 2 — requires Phase 1 base (scale, mesh, materials, adapter QA).

**Knowledge:** `knowledge/12-industrial-design/door-design.md`, `window-design.md`, `glass-types-and-performance.md`, `frame-and-seal-materials.md`; `knowledge/15-building-elements-details/door-window-wall-junctions.md`, `drip-edge-abchakan.md`  
**Evidence:** `experiments/creative-doors-windows-2026-07-13/`  
**Ops:** `create_door_assembly`, `create_window_assembly`, `carve_opening`, `assign_material`

## When to use

- Any GoalExecution that claims fenestration (not cube holes alone).
- Educational doorsets: frame + leaf + hardware cue + threshold.
- Windows: frame + sill (+ sill nose / آبچکان cue) + sash/lites + optional mullion.
- Reviewing junctions: seal/sill slope narrative from domain 15 (researched).

## Procedure — doorset (not a cube)

```
- [ ] 1. Host wall exists; scale applied
- [ ] 2. Opening sized (clear width/height); carve or leave pocket for assembly
- [ ] 3. create_door_assembly: frame, stiles/rails, panel or glass, threshold, handle
- [ ] 4. Materials: frame ≠ glass/panel
- [ ] 5. QA: leaf clears threshold; no clip with wall; swing space noted if plan-level
```

Industrial mindset (domain 12): doors are **doorsets** with performance classes (air/water/wind/thermal) in real specs — Blender demo is geometry + readability, not CE marking.

## Procedure — window assembly

```
- [ ] 1. Wall + opening
- [ ] 2. create_window_assembly: frame, sill, sash, IGU lite(s), optional mullion
- [ ] 3. Sill projects; SillNose stands in for آبچکان (educational, not certified flashing)
- [ ] 4. Glass material with transmission cue
- [ ] 5. QA: sill slopes idea outward; drip interrupts underside flow (knowledge entry)
```

## Procedure — wall junction awareness

From researched details (do not invent code numbers):

1. Seal / frame continuity matters more than “pretty glass”.
2. Sill drip / آبچکان breaks capillary return to the wall.
3. Head flashing / eaves logic lives in roof-eaves knowledge — call out if roof meets opening.

## Adapter usage

- Prefer assembly ops over naked `carve_opening` for demos that claim “doors/windows”.
- Carve still valid for massing-only openings when assemblies would overfit.
- Do not widen assembly schemas without ADR.

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Single cube “door” flush in wall | Not a doorset | `create_door_assembly` |
| Opening with no sill / threshold | Unreadable + wrong water story | Sill + threshold |
| Same material for frame and glass | QA fail | Separate materials |
| Claiming EN/IBC compliance from mesh | Overclaim | Cite researched limitations |

## Related skills

- Base: `design-materials-basics`, `design-daedalus-blender-adapter`
- Details: `design-building-elements-details`
- Plans: `design-villa-to-lowrise-plans`
