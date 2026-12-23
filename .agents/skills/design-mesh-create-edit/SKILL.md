---
name: design-mesh-create-edit
description: >-
  Creates and edits Blender meshes for architecture: primitives, extrude, inset,
  bevel, boolean openings, and clean topology. Use after design-blender-fundamentals
  when building or refining massing geometry, openings, or hard-surface cleanup.
---

# Design — Mesh Create & Edit

**Phase:** 1 — requires `design-blender-fundamentals` (especially Apply Scale).

**Knowledge:** `knowledge/13-blender-modeling/mesh-primitives.md`, `edit-mode-concepts.md`, `mesh-edit-operations.md`  
**Evidence:** `experiments/blender-shapes-edit-2026-07-13/`

## When to use

- Block out buildings from Cube / Cylinder / Plane / Circle.
- Grow massing with Extrude / Inset (not only scaled cubes).
- Punch openings (prefer Boolean Difference for automation).
- Clean doubles / dissolve after boolean.

## Procedure — choose a primitive

| Goal | Start with |
|---|---|
| Box building / cutter | Cube |
| Column / pipe | Cylinder |
| Floor plate / ground | Plane (+ Solidify later) |
| Footprint extrusion | Circle or Plane → Extrude / Solidify |
| Dome / blob test | UV Sphere (poles hurt loop cuts) |
| Uniform sphere / sculpt base | Icosphere (watch subdivision count) |

Prefer the **simplest** silhouette. Do not start with Monkey for production geometry.

Headless create examples:

```python
bpy.ops.mesh.primitive_cube_add(size=2.0, location=(0, 0, 0))
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.3, depth=3.0)
bpy.ops.mesh.primitive_plane_add(size=10.0)
```

DAEDALUS adapter today exposes mainly `create_cube`; other primitives are learning / experiment path until ADR-extended.

## Procedure — Edit Mode workflow (architectural)

```
Task Progress:
- [ ] 1. Primitive at correct size (Apply Scale if scaled)
- [ ] 2. Loop cuts for floor lines / wing splits (Ctrl-R / loopcut_slide)
- [ ] 3. Extrude faces for volumes (wings, parapets, plinths)
- [ ] 4. Inset + Extrude or Boolean for openings
- [ ] 5. Bevel hard edges (edit or modifier)
- [ ] 6. Merge By Distance; remove internal faces
- [ ] 7. Confirm manifold enough for Boolean / Solidify
```

### Extrude

Push selected faces along normals to add volume.

```python
bpy.ops.object.mode_set(mode="EDIT")
# select target face(s) via bmesh or ops
bpy.ops.mesh.extrude_region_move(
    TRANSFORM_OT_translate={"value": (0.0, 0.0, 1.0)}
)
bpy.ops.object.mode_set(mode="OBJECT")
```

### Inset

Create a border for window recesses: `bpy.ops.mesh.inset(thickness=..., depth=...)`.

### Bevel (Edit)

One-shot chamfer: `bpy.ops.mesh.bevel(...)`. Prefer **Bevel modifier** when width will iterate (`design-modifiers-massing`).

### Loop Cut

Add supporting edges before Subdivision Surface so boxes stay boxy. Stops at poles / bad topology.

### Boolean openings (preferred for DAEDALUS automation)

1. Create cutter cube sized to opening.
2. Apply Scale on both host and cutter.
3. Boolean DIFFERENCE → Apply → delete cutter (matches `carve_opening`).
4. Merge By Distance on host.

### Merge / Dissolve

- **Merge By Distance** — weld doubles after boolean.
- **Dissolve** — simplify flat regions; may create n-gons (hurts later loop cuts).

## Clean topology checklist

- [ ] Prefer quads on deforming / subdiv surfaces; tris OK on flat caps
- [ ] No internal faces; no loose verts
- [ ] Normals consistent (recalculate outside if shading wrong)
- [ ] Openings have thickness context (wall depth), not paper-thin cuts only
- [ ] Object scale is `(1,1,1)`

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Cubes-as-architecture (scaled boxes only) | Unreadable; no openings / floors | Extrude wings + carve openings + materials |
| Knife in headless CI | Interactive / fragile | Boolean or bmesh |
| UV Sphere poles for façade loops | Loop Cut dies | Cubes + loop cuts, or retopo |
| Leaving non-manifold after boolean | Next Solidify/Boolean fails | Merge, delete internals, check manifold |
| Huge Icosphere subdivisions | Crash / OOM | Subdivisions ≤ 3–4 for learning |

## Related skills

- Prev: `design-blender-fundamentals`
- Next: `design-modifiers-massing`, `design-materials-basics`
- Assemblies: `design-doors-windows-assemblies`, `design-stairs-landings-guards`
