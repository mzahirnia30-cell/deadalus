---
name: design-daedalus-blender-adapter
description: >-
  Maps DAEDALUS GoalExecution actions to Blender adapter operations, explains when
  to extend the adapter via ADR, and enforces QA gates (no clipping, baked scale,
  readable architecture). Use when planning Blender runs, writing scene plans,
  debugging SUPPORTED actions, or deciding experiment vs productized ops.
---

# Design — DAEDALUS Blender Adapter

**Phase:** 1 — bridges software base → GoalExecution.

**Knowledge:** `knowledge/13-blender-modeling/daedalus-blender-adapter-mapping.md`  
**ADRs:** ADR-0002 (process boundary), ADR-0003 (declarative scene plan), ADR-0018 (architectural ops), ADR-0019 (materials), ADR-0020 (assemblies)  
**Code:** `integrations/blender/adapter.py`, `translator.py`, `worker_script.py`, `worker_assemblies.py`, `layouts.py`, `scene.py`

## When to use

- Compiling goals → scene-plan operations.
- Choosing subprocess vs in_memory mode.
- Deciding whether a Blender capability belongs in an **experiment script** or needs an **ADR + translator** extension.
- Running QA after villa / stair / fenestration demos.

## Invocation path (do not redesign)

1. `BlenderAdapter(mode="subprocess", blender_executable=… or DAEDALUS_BLENDER)`.
2. Write `scene-plan.json`: `{schema_version, operations[], load_blend?, save_blend?}`.
3. `blender --background --factory-startup --disable-autoexec --python worker_script.py -- <plan> <result>`.
4. Worker applies ops; optional save `.blend`; `result.json` names.
5. Session `.blend` accumulates multi-action GoalExecution runs.

`mode="in_memory"`: named objects only — **cannot** prove mesh topology, bevel, manifold boolean.

## Supported ops → Blender concepts

| Adapter op | Modeling concept |
|---|---|
| `reset_scene` | Empty factory scene |
| `create_cube` | `primitive_cube_add` + location/scale |
| `set_transform` | Object location/scale |
| `carve_opening` | Boolean DIFFERENCE + apply + marker |
| `create_street` | Scaled cube slab (not Plane) |
| `assign_material` | Principled Base Color |
| `create_door_assembly` | Frame / leaf / glass / threshold / handle |
| `create_window_assembly` | Frame / sill / sash / IGU / mullion |
| `create_stair_flight` | Risers/treads, optional handrail/landing; stringers off by default |
| `create_housing_complex` | Linked units + carves — **avoid for precise demos** |
| Layout composers | `precise_villa_steps` / `low_rise_duplex_steps` |
| `save` / `validate` | IO / counts |

## Three layers (always distinguish)

| Layer | What it is | Where |
|---|---|---|
| (1) Blender can do | Full bpy / modifiers / curves | Manual + experiments |
| (2) Adapter wraps | SUPPORTED action_types only | translator + worker |
| (3) Experiments prototype | Standalone `--python` | `experiments/*` — **no schema widen without ADR** |

## When to extend the adapter

Extend **only** when:

1. A falsifiable experiment proved the `bpy` pattern.
2. GoalExecution needs the op repeatedly (not one-off learning).
3. An ADR documents op name, params, failure modes, validation.
4. Translator allow-list + worker handler + tests land together.

Do **not** invent new governance frameworks; do **not** silently add undocumented action types.

## Three layers reminder (walls)

| Layer | Walls today | Architect-grade |
|---|---|---|
| (1) Blender | Full bpy boolean shell | Use in experiments via `wall_continuity` |
| (2) Adapter | Mostly `create_cube` + carve | Do **not** claim continuous walls from four cubes |
| (3) Experiment | Prototype shell + union | Promote to ADR only after falsifiable PASS |

Knowledge that says “butt joints are OK” is **circulation-clearance advice**, not a license for edge-only seams. Prefer shell; if segments remain, require overlap bite ≥5 mm (`corner_ok`).

## QA gates (mandatory before “architecture done”)

```
Readable architecture QA:
- [ ] Applied / baked scale on architectural meshes (scale ≈ 1,1,1)
- [ ] No clipping: walls vs stairs, doors vs jambs, rail vs slab
- [ ] Openings are carved or assembled — not painted cubes
- [ ] Floors / rooms / circulation named when Stage 1–2 layout claims precision
- [ ] Stairs: pitched handrail + posts on treads — no floor-level fake stringers
- [ ] Roofs connected / supported — no floating roof slabs
- [ ] Materials distinguish glass / opaque / trim
- [ ] In-memory tests not cited as mesh topology proof
- [ ] Wall continuity / plan±1cm / circulation — design-architect-visual-qa
- [ ] Never PASS while proof cameras hide defining walls
```

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Cubes-as-architecture via `create_housing_complex` grids | Unreadable | Continuous shell + assemblies |
| Edge-butt perimeter as “joined” | Visible gaps; false QA | `build_rect_wall_shell` |
| Fake stringers / floor bars as railings | Past failure mode | `with_handrail=True`, stringers off; posts on treads |
| Floating roofs | No bearing narrative | Support walls / beams; check Z alignment |
| Inventory green = architecture done | Past villa lie | Architect visual QA + Read PNGs |
| Widening SUPPORTED in a learning chat | Constitution / ADR bypass | Experiment → ADR → PR |
| Claiming Zaha/freeform from cube ops | Capability lie | See `design-form-finding-prep` (prep only) |
| Claiming Burj before crash graduation | Capability theater | E1+E2 exit exams first |

## Related skills

- Base: `design-blender-fundamentals` … `design-materials-basics`
- Assemblies: Phase 2 door/window/stair/villa skills
- Visual QA: `design-architect-visual-qa`
- Multi-agent: `design-orchestration`
