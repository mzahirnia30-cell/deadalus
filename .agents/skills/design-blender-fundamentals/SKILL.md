---
name: design-blender-fundamentals
description: >-
  Teaches Blender viewport navigation, Object vs Edit Mode, transforms, origins,
  and Apply Scale for DAEDALUS architectural modeling. Use when starting any
  Blender massing/geometry work, fixing non-uniform scale bugs, setting origins
  for Mirror, or before mesh edit / modifier skills.
---

# Design — Blender Fundamentals

**Phase:** 1 (software base) — load **before** mesh-edit, modifiers, materials, or assemblies.

**Knowledge:** `knowledge/13-blender-modeling/edit-mode-concepts.md`, `mesh-primitives.md`  
**Evidence:** `experiments/blender-shapes-edit-2026-07-13/`, `experiments/phase1-apply-scale-2026-07-13/`

## When to use

- First Blender task in a session (viewport + mode hygiene).
- After scaling objects with `S` or setting `scale=` on create — **always apply scale**.
- Before Mirror / Solidify / Boolean / Bevel (they assume unit object scale).
- Debugging “thickness wrong”, “bevel uneven”, “boolean fails”, “mirror off-plane”.

## Procedure — session setup

1. Confirm Blender binary (DAEDALUS: env `DAEDALUS_BLENDER` or explicit path; learning machine often 5.1.x).
2. Prefer headless for proofs: `blender --background --factory-startup --python <script>.py -- <outdir>`.
3. Interactive: Numpad / View menu for ortho; middle-mouse orbit; Shift+MMB pan; scroll zoom.
4. Keep **Scene Unit Scale = 1.0**; treat 1 Blender unit = 1 meter for architecture unless the goal says otherwise.
5. **Architect eye:** after any massing, think “would this build?” — continuous walls, exact meters, readable circulation — not “did JSON say ok?”

## Procedure — plan meters = mesh meters

1. Publish footprint and wall thickness in `plan.json` (meters).
2. After build, compare world AABB to plan with tolerance **±0.01 m** (`wall_continuity.footprint_delta`).
3. Do **not** silently shrink slabs “to avoid z-fight” — that creates floor–wall gaps and fake scale.
4. Stair / door locations in plan must match mesh (±1 cm); drift is a fail.

## Procedure — Object Mode vs Edit Mode

| Mode | Operates on | Use for |
|---|---|---|
| **Object** | Whole object (location/rotation/scale, modifiers, materials) | Place massing, apply transforms, stack modifiers |
| **Edit** | Vertices / edges / faces | Extrude, inset, loop cut, topology cleanup |

Checklist:

```
- [ ] Know which mode you are in before transforming
- [ ] Object origin ≠ selected vertex (origin is the orange dot)
- [ ] Exit Edit Mode before applying object-level scale
```

Toggle: `Tab` (UI) or `bpy.ops.object.mode_set(mode='EDIT'|'OBJECT')`.

## Procedure — transforms (G / R / S)

1. **Grab (G)** — move object or selection.
2. **Rotate (R)** — rotate; constrain with X/Y/Z.
3. **Scale (S)** — change display size; **does not rewrite mesh dimensions until Applied**.
4. Prefer creating primitives at final size (`size=`, `radius=`, `depth=`) over non-uniform `S` for architecture.
5. If you must scale in Object Mode → **Apply Scale immediately** (next section).

## Procedure — Apply Scale (critical)

Past DAEDALUS failures: non-uniform object scale → wrong Solidify thickness, uneven Bevel, bad Boolean, broken stair proportions.

**UI:** Object → Apply → Scale (or Ctrl-A → Scale).  
**Headless pattern (single object):**

```python
import bpy

obj = bpy.data.objects["Wall"]
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
assert all(abs(c - 1.0) < 1e-6 for c in obj.scale), obj.scale[:]
```

Rules:

1. Apply **scale only** unless you intentionally bake location/rotation.
2. Apply **before** Solidify / Bevel / Boolean / Array that depend on local axes.
3. After Apply Scale, mesh datablock holds real dimensions; `obj.scale` is `(1,1,1)`.
4. Never leave cutters or walls at `(2, 0.5, 3)` object scale in a finished architectural scene.

## Procedure — origins

1. Origin is the pivot for rotate/scale and Mirror symmetry plane.
2. Wrong origin → Mirror fails; stairs “float” relative to floor.
3. Fixes:
   - Origin to Geometry (center of bounds/median).
   - Codex to World Origin → Origin to 3D Codex (for Mirror on world axis).
4. For bilateral façades: put origin on the symmetry plane **before** Mirror.

## QA gates (fundamentals)

- [ ] Every architectural object has `scale ≈ (1,1,1)` after modeling
- [ ] Mode is Object when applying transforms / modifiers apply
- [ ] Origins sit on intended pivots (floor corner, symmetry plane, stair start)
- [ ] No “visual size” achieved only by unapplied scale
- [ ] Plan footprint vs mesh AABB within ±1 cm
- [ ] Prefer continuous wall shell (`wall_continuity.build_rect_wall_shell`) over four edge-butt cubes

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Non-uniform Object scale left unapplied | Solidify/Bevel/Boolean lie | Apply Scale; or set mesh size at create |
| Editing in Object Mode expecting topology change | Only transforms object | Enter Edit Mode |
| Confusing origin with a vertex | Wrong Mirror / rotate | Set origin deliberately |
| Cubes as finished “architecture” with only scale | Unreadable massing | Proceed to mesh-edit + openings + materials |

## Related skills (next)

1. `design-mesh-create-edit` — primitives + extrude/inset/bevel topology  
2. `design-modifiers-massing` — Array/Mirror/Solidify/Bevel/Boolean  
3. `design-daedalus-blender-adapter` — GoalExecution mapping + QA  
4. `design-architect-visual-qa` — fail-closed human + geometric gates
