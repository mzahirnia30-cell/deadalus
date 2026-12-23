---
name: design-modifiers-massing
description: >-
  Uses Blender modifiers Array, Mirror, Solidify, Bevel, and Boolean for
  architectural massing. Use after fundamentals and mesh-create-edit when building
  walls, repeated units, symmetric façades, openings, or non-destructive soft edges.
---

# Design — Modifiers for Massing

**Phase:** 1 — requires Apply Scale (`design-blender-fundamentals`).

**Knowledge:** `knowledge/13-blender-modeling/massing-modifiers.md`, `daedalus-blender-adapter-mapping.md`  
**Evidence:** `experiments/blender-shapes-edit-2026-07-13/` (Bevel + Boolean applied)

## When to use

- Wall thickness from planar footprints → **Solidify**
- Window/door cutters → **Boolean Difference**
- Soft readable corners → **Bevel**
- Housing grids / repeated bays → **Array**
- Bilateral façades → **Mirror**
- Organic densification → **Subdivision Surface** (careful; not default for box architecture)

## Procedure — stack order (typical)

1. Ensure `obj.scale ≈ (1,1,1)`.
2. Place origin correctly (Mirror plane / Array start).
3. Add modifiers bottom→top as needed; evaluate interactions.
4. Apply only when downstream Edit Mode or assembly needs a frozen mesh.
5. For DAEDALUS product path: Boolean carve is applied immediately (stable mesh for further ops).

Recommended learning order: **Bevel → Boolean → Solidify → Mirror → Array → Subsurf**.

## Modifier recipes

### Boolean (openings / unions)

```python
mod = host.modifiers.new(name="Carve_Window", type="BOOLEAN")
mod.operation = "DIFFERENCE"  # or UNION / INTERSECT
mod.object = cutter
# Prefer Exact if Float fails; Manifold needs clean manifold meshes
bpy.ops.object.modifier_apply(modifier=mod.name)
```

DAEDALUS `carve_opening` / `_carve_into_mesh`: Difference + apply + remove cutter.

### Solidify (wall shells)

```python
sol = plane.modifiers.new(name="Wall", type="SOLIDIFY")
sol.thickness = 0.2  # meters if unit=1m
# Simple vs Complex: Complex for non-manifold / sharp corners when Simple fails
```

Fails under non-uniform object scale — Apply Scale first.

### Bevel (readable massing)

```python
bev = obj.modifiers.new(name="Bevel", type="BEVEL")
bev.width = 0.05
bev.segments = 2
bev.limit_method = "ANGLE"
```

### Mirror (symmetry)

1. Origin on symmetry plane.
2. Enable axis; use Bisect/Clipping/Merge as needed.
3. Wrong origin → duplicated gap or overlap — fix origin, do not “scale to hide”.

### Array (unit repetition)

- Relative/constant offset for bay spacing.
- Realize Instances / apply before some booleans on copies (version-dependent).
- Prefer linked datablocks for identical housing units when per-unit carves are not needed.

### Subdivision Surface

- Add supporting loop cuts first (`design-mesh-create-edit`).
- Keep Viewport levels low (1–2).
- Without loops, cubes become blobs — **not** readable architecture.

## QA gates (modifiers)

- [ ] Scale applied before Solidify/Bevel/Boolean
- [ ] Cutters deleted or hidden after applied Difference
- [ ] Mirror origin verified on plane
- [ ] Array count/spacing readable as architecture, not noise
- [ ] Subsurf not used as a substitute for detailing openings

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Boolean on non-manifold / overlapping junk | Glitches, holes | Clean mesh; Exact solver |
| Solidify with unapplied scale | Uneven thickness | Apply Scale |
| Mirror with origin at corner of building | Wrong symmetry | Origin to mid-plane |
| Subsurf on bare massing cube as “design” | Soft blob, not architecture | Loop cuts + controlled levels, or skip |
| Unapplied Array forever when exporting | Missing geometry downstream | Apply/realize when freezing |

## Adapter gap note

Today DAEDALUS productizes Boolean carve; Solidify/Bevel/Array/Mirror/Subsurf are **learning / experiment** until ADR extends worker ops. Prototype in standalone `--python` scripts first (`design-daedalus-blender-adapter`).

## Related skills

- Prev: `design-blender-fundamentals`, `design-mesh-create-edit`
- Next: `design-materials-basics`, `design-daedalus-blender-adapter`
- Freeform prep: `design-form-finding-prep` (Subsurf + curves — not Zaha delivery)
