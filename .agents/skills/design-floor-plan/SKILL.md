---
name: design-floor-plan
description: >-
  Designs architectural floor plans (طراحی پلان): program, adjacency, zoning,
  circulation, named rooms, openings as a horizontal section — not a cube grid.
  Use for طراحی پلان, floor plan, parti-to-plan, room layout, or bubble diagrams.
  Execution composers stay in design-villa-to-lowrise-plans. Not mid/high-rise.
---

# Design — Floor plan (طراحی پلان)

**Section:** S2 of `design-architecture-drawing-set`  
**After:** S0 parti + S1 site. **Then execute with:** `design-villa-to-lowrise-plans`  
**Knowledge:** prize-plan-parti, year1-studio-furniture, villa-single-family, anti-box, architectural-scale  
**Typical ISO paper:** 1:50 or 1:100. Plan = **horizontal section ~1.2 m AFF**, not roof-from-sky.  
**Honesty:** CF-01 / CF-03 — room mm are hypotheses unless cited. `bim_pass=false` until استاد Self-Read.

## When to use

- Designing or repairing a plan (program → rooms → openings).
- User says طراحی پلان / floor plan / پلان طبقات.
- Named-room JSON exists but circulation is leftover corridor.

**Not** for painting rooms on a rectangle. **Not** T3 door detailing while T1 is the live studio gate (studio lock: do not smash x=80000 / x=170000).

## Procedure

```
- [ ] 1. Program list: public / service / private / wet / outdoor. Count rooms
- [ ] 2. Adjacency: kitchen–dining, bath–bed, entry–living. Write a 6-cell matrix
- [ ] 3. Parti: L / U / bar / court — one diagram. Rectangle of equal cells FAIL_CLOSED
- [ ] 4. Zoning on the site footprint (from S1). Public toward arrival; private quieter
- [ ] 5. Circulation: one readable path Entry → living → private. Hall is a room, not residue
- [ ] 6. Named rooms with millimetres (model 1:1). Publish plan.json / program
- [ ] 7. Furniture as plan (T1 literacy) — conversation group; skip-GM wet rooms
- [ ] 8. Openings: doors with swing; windows on elevations later must match
- [ ] 9. Continuous wall shell, not four edge-butt cubes
- [ ] 10. Mark section cut line(s) for S3
- [ ] 11. design-architect-visual-qa on the plan view (1.2 m cut, not roof)
```

## Zoning (minimum villa)

| Zone | Typical rooms | Fail if |
|---|---|---|
| Arrival | پیش‌ورودی / loggia | Front door dumps into a bed |
| Public | living, dining | No facing place / no outdoor room |
| Service | kitchen, pantry, bath | Kitchen as leftover corner |
| Private | bedrooms | Bed overlapping door swing |
| Outdoor | loggia / court | Open north cube sold as Caspian loggia |

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Equal-area named grid | Mason box | Parti + adjacency |
| Roof-looking top view | Headers hide doors | ~1.2 m AFF section |
| Corridor leftover | Not a plan | Draw hall as a space |
| GM cubes as WC | Family discipline | Skip-GM or real families |
| Copy prize millimetres | CF-PRIZE-01 | Our parti, our mm |

## After this sheet

`design-villa-to-lowrise-plans` to build. `design-building-section` using the marked cut. Elevations must agree with window/door positions.
---
