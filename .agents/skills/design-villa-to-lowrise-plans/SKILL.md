---
name: design-villa-to-lowrise-plans
description: >-
  Executes Stage 1–2 of the villa→tower roadmap: readable single-family villas
  and low-rise multi-unit plans with named rooms, circulation, openings, and
  assemblies — not cube grids. Use for villa/duplex/low-rise GoalExecution and
  precise_villa / low_rise_duplex layout composers. Does not build mid/high-rise
  or Burj.
---

# Design — Villa to Low-Rise Plans (Stages 1–2)

**Phase:** 2 — requires Phase 1 + doors/windows + stairs skills as needed.

**Knowledge:** `knowledge/13-building-design/curriculum-villa-to-tower.md`, `villa-single-family.md`, `low-rise-multi-unit.md`, `technical-systems-envelope-mep-egress.md`  
**Evidence:** `experiments/roadmap-execution-villa-2026-07-13/`, `roadmap-clean-duplex-stair-2026-07-13/`  
**Layouts:** `integrations/blender/layouts.py` — `precise_villa_steps`, `low_rise_duplex_steps`  
**Deferred:** mid-rise, high-rise, Burj Khalifa (`research/future-burj-khalifa-climax.md`)

## When to use

- Stage **1** villa / single-family massing with rooms and openings.
- Stage **2** low-rise multi-unit / duplex with shared vertical circulation.
- Roadmap demos that must look like buildings, not housing cube grids.
- **Not** for tower cores, megatall, or freeform landmarks.

## Roadmap position

```
Stage 1 Villa → Stage 2 Low-rise → (later) Mid-rise → High-rise
                              ↘ Burj climax = DEFERRED until user says go
```

This skill covers **Stages 1–2 only**.

## Procedure — Stage 1 villa

```
- [ ] 1. Site / footprint rectangle; unit scale = meters; publish plan.json
- [ ] 2. Named spaces: living, kitchen, bed, bath, circulation (as goal requires)
- [ ] 3. Continuous exterior walls: ONE shell per story via wall_continuity
      (outer−inner boolean) — NOT four edge-butt cubes
- [ ] 4. Interior partitions with end_overlap into shell; consistent thickness
      (e.g. exterior 0.20 m, interior 0.10–0.15 m)
- [ ] 5. Floor slabs match footprint (±1 cm) — no silent insets
- [ ] 6. Openings carved; door/window assemblies seated in openings
- [ ] 7. Roof supported (no floating slab)
- [ ] 8. Materials: wall / roof / glass / trim
- [ ] 9. If two-story — stairs skill + L1 well + readable path
- [ ] 10. design-architect-visual-qa PASS (geometric + Read PNGs)
```

Prefer experiment-grade continuous shells / `wall_continuity` over `create_housing_complex` grids.
`precise_villa_steps` is legacy massing — upgrade walls before citing as architect-grade.

## Procedure — Stage 2 low-rise / duplex

```
- [ ] 1. Stack or side-by-side units with party-wall / floor separation readable
- [ ] 2. Shared or per-unit stair with پاگرد and rail when multi-story
- [ ] 3. Entries and egress path named (simple residential — not full IBC high-rise)
- [ ] 4. Fenestration assemblies on street façades
- [ ] 5. Avoid linked-cube housing grids for “precise” demos
- [ ] 6. Validate no clipping between stair and slabs
```

## Massing → architecture (domain 04)

1. Massing alone is not architecture — add streets/setbacks when urban context is claimed (`knowledge/04-architecture/`).
2. Name rooms and circulation before claiming “plan”.
3. Openings must be voids or assemblies, not texture.

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| `create_housing_complex` cube grid as villa | Past unreadable output | Continuous shell + named rooms |
| Edge-butt perimeter cubes | Visible corner seams; false “joined” | `build_rect_wall_shell` |
| Undersized slabs to dodge z-fight | Scale/gap lies | Full footprint slabs; correct Z stack |
| Floating roof | No structure story | Bear on walls |
| Stair without landing/rail on duplex | Failure mode | Stairs skill |
| Inventory QA green without PNG Read | False graduation | Architect visual QA |
| Jumping to mid-rise/Burj | Roadmap violation | Crash graduation E1+E2 first |
| Map-asset import as “design” | DAEDALUS generates from goals | Compose from ops |

## Related skills

- Fenestration: `design-doors-windows-assemblies`
- Stairs: `design-stairs-landings-guards`
- Visual QA: `design-architect-visual-qa`
- Details: `design-building-elements-details`
- Orchestration: `design-orchestration`
