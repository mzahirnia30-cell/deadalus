---
name: design-materials-basics
description: >-
  Assigns PBR-ish Principled BSDF materials in Blender for architectural
  glass, metal, concrete, and wood. Use when coloring massing, door/window
  assemblies, or GoalExecution assign_material actions need readable material cues.
---

# Design — Materials Basics (Blender)

**Phase:** 1 — after objects exist with applied scale.

**Knowledge:** `knowledge/13-building-design/materials-systems-building-scale.md`, `knowledge/12-industrial-design/glass-types-and-performance.md`, `frame-and-seal-materials.md`  
**Adapter:** `assign_material` (ADR-0019) — Principled Base Color (+ optional transmission for glass)  
**Evidence:** villa/low-rise layouts; `experiments/creative-doors-windows-2026-07-13/`; `integrations/blender/layouts.py` palette

## When to use

- Distinguish wall / roof / glass / metal / wood in screenshots and QA.
- Door/window assemblies (frame vs lite vs sill).
- GoalExecution `assign_material` on named targets.
- **Not** for certified energy/U-value simulation — visual + educational only unless a later research task upgrades it.

## Procedure — Principled BSDF assignment (headless)

```python
import bpy

def ensure_material(name: str, color_rgb: tuple[float, float, float], *, transmission: float | None = None):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color_rgb, 1.0)
        if transmission is not None:
            # Blender 4+/5: Transmission Weight; older: Transmission
            key = "Transmission Weight" if "Transmission Weight" in bsdf.inputs else "Transmission"
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = transmission
    return mat

def assign(obj_name: str, mat_name: str, color, *, transmission=None):
    obj = bpy.data.objects[obj_name]
    mat = ensure_material(mat_name, color, transmission=transmission)
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
```

DAEDALUS worker path: `assign_material` op sets Base Color on Principled; assemblies may set transmission for glass.

## Suggested architectural palette (linear RGB cues)

| Role | Cue | Notes |
|---|---|---|
| Concrete / plaster | Mid gray cool | Walls, slabs |
| Wood | Warm brown | Doors, rail tops (visual) |
| Metal | Low-sat gray + higher Metallic if available | Frames, handrails |
| Glass | Pale blue/gray + Transmission | Lites; keep Base Color light |
| Roof / asphalt | Dark gray-brown | Roof planes |
| Vegetation (site) | Muted green | Optional context only |

Keep contrast high enough that openings and floors read in clay/viewport shading.

## Procedure — GoalExecution / adapter

1. Prefer named objects (`Wall_North`, `Glass_W01`) before assign.
2. Emit `assign_material` with stable material key from layout palette.
3. Do not invent new adapter material schemas without ADR.
4. Materials are slots on mesh objects — apply after create/carve.

## QA gates (materials)

- [ ] Glass vs opaque clearly different in viewport/render proof
- [ ] Frame and glass not the same material on door/window assemblies
- [ ] No “everything default gray” on finished Stage 1–2 demos
- [ ] Claims limited to visual assignment — not code-certified performance

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| One material for whole villa | Unreadable architecture | Separate wall / roof / glass / trim |
| Claiming U-values from Base Color | False confidence | Point to domain 12 glass/frame research |
| Emission-neon “glass” | Looks like UI toy | Transmission + pale base |
| Assigning before object exists | Adapter/worker miss | Create → carve → assign |

## Related skills

- Prev: `design-blender-fundamentals`, `design-mesh-create-edit`
- With: `design-doors-windows-assemblies`, `design-villa-to-lowrise-plans`
- Adapter rules: `design-daedalus-blender-adapter`
