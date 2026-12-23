---
name: street-eye-rhino-soft-form
description: >-
  Port Rhino-like soft connected form literacy into Blender for Street Eye /
  2026 residential. Never ship unfilleted box clusters as architecture. Use
  Bevel, curve-to-mesh, Boolean+cleanup, Subsurf creases. Honesty: mesh ≠ NURBS.
  Use when modeling contemporary facades, apartments, massing joins, or when
  user rejects cube-world bias.
---

# Street Eye — Rhino soft form → Blender

**Read with:** `design-form-finding-prep`, `design-mesh-create-edit`, `design-modifiers-massing`, `design-blender-fundamentals`  
**Live Eye:** `street-eye-live-sync` · `experiments/ba-street-eye-lab-001/LIVE_EYE.md`  
**NEVER_REPEAT:** M-DIST-023 (box-world), M-DIST-024 (hard abutments)

## Hard rule

**Never ship unfilleted box clusters as “architecture.”**  
Volumes must **connect softly** (fillet / bevel / shared blended edge) or explicitly document a temporary graybox with `BOX_FAIL` eye — not as finished 2026 craft.

## Rhino → Blender map (implement, don’t just name)

| Rhino | Blender ops (educational) |
|---|---|
| Curves / control points | Bezier / NURBS curves; Geometry Nodes Curve to Mesh; Convert → Mesh |
| Fillet edge / blend | **Bevel** modifier (Width / Weight limit); support loops before Subsurf |
| Soft join / continuity | Boolean **Union** + Bevel cleanup **or** Subsurf + crease; avoid hard cube abutments without fillet |
| Loft / extrude along | Curve Extrude/Bevel Object; Array along curve; bridge loops + Subsurf if no loft addon |
| Surface continuity G0/G1 cue | Shared edge + matching bevel radii; **honesty:** not true NURBS G2 CAD |

## Checklist before claiming facade / apt progress

```
- [ ] Massing corners have readable soft radius OR intentional sharp with support loops
- [ ] Joined volumes show connected fillet — not two cubes kissing
- [ ] At least one curve-driven or rounded cue (canopy arc, arched head, rounded parapet, soft balcony edge)
- [ ] Apply Scale before Bevel/Boolean
- [ ] LIVE_EYE Self-Read done; VISION notes where continuity still fails vs Rhino
- [ ] No claim of Rhino/NURBS precision
```

## Procedure — soft join (minimum)

1. Two masses as separate meshes → Boolean **Union** (Exact) → Apply  
2. Bevel modifier amount ~0.05–0.15 m (street-readable) → Apply or keep live  
3. Optional Subsurf level 1 with crease on window reveals  
4. Still compare: `BOX_FAIL` vs `SOFT_PARTIAL`

## Procedure — curve canopy / arch (minimum)

1. Bezier curve for header or canopy centerline  
2. Geometry: Extrude / Bevel depth for thickness  
3. Convert to mesh; Solidify if needed; parent under `*_Root`  
4. Self-Read: arc must read as **curve**, not stacked boxes

## VISION prompts (2026)

- Continuous cladding wrap around soft corner  
- Thin frame in deep soft reveal  
- Balcony slab with rounded front edge  
- Parapet that turns the corner (not mitred knife cubes)

## Honesty

Blender mesh Bevel ≠ Rhino FilletEdge NURBS accuracy. Goal = **visual softness + connectivity literacy** for Street Eye / educational 2026 residential — not CAD certification.
