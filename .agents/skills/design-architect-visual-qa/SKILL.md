---
name: design-architect-visual-qa
description: >-
  Architect-grade visual QA for DAEDALUS Blender buildings: wall continuity,
  plan–mesh dimension audit (±1 cm), circulation path checks, multi-angle
  renders mandatory, and human PNG self-check before any PASSED claim. Use
  before marking villa/stair/duplex success; never trust inventory-only gates.
---

# Design — Architect Visual QA

**Phase:** 2 gate — runs **after** modeling, **before** any success claim.

**Knowledge:** `docs/assessment/2026-07-13-why-architecture-keeps-failing.md`, `wall-junctions.md` (upgrade: shell > edge butt), stair domains 14  
**Code:** `integrations/blender/wall_continuity.py`, `scripts/visual_qa_villa.py` (extend; do not weaken)  
**Evidence bar:** Agent must **Read** PNGs with the image tool and reject garbage.

## When to use

- Any claim of villa / duplex / stair / fenestration “done”
- After GoalExecution or experiment `--python` builds
- Exit exams E1/E2 on the crash graduation syllabus

## Hard fails (cannot PASS)

```
- [ ] Corner gap > 5 mm OR edge-only butt (overlap on one axis ≈ 0)
- [ ] Plan footprint vs mesh AABB delta > 1 cm
- [ ] Stair approach clear < 1.2 m OR approach blocked by wall mesh
- [ ] Stair destination (landing / L1 well) not readable in dedicated view
- [ ] Proof camera hides walls that define the space being judged
- [ ] Door/window assemblies floating outside carved openings
- [ ] Orphan / extra floor volumes / unbaked scale
- [ ] Agent eye rejects PNGs (toy proportions, seams, unclear circulation)
- [ ] Near-black exterior / proof frames (mean luma < 0.05) — size alone is not enough
- [ ] “Top plan” is roof-looking only (headers hide doors) — must be ~1.2 m AFF section
- [ ] Story-scoped walls violated (L0 extruded through L1 corridor)
```

## Plan view rule (ملکه ذهن)

Architectural plans are **horizontal sections**, not camera-from-sky. Door headers hide apertures in true top-down. Jury `top_plan` must section-cut (~1.2 m above finish floor) and hide fenestration assemblies so carved openings read.Inventory-only green (`orphans=[]`, name counts) is **necessary but not sufficient**.

## Procedure

```
- [ ] 1. Load plan.json — publish exact meters
- [ ] 2. wall_continuity corner probes on exterior corners (+ interior T if claimed)
- [ ] 3. footprint_delta(mesh, plan, tol_m=0.01)
- [ ] 4. Circulation samples: Entry → stair approach → first tread → landing → bedroom door
- [ ] 5. Render ≥6 angles × 2 runs (see set below)
- [ ] 6. Read every PNG; write fails[] if human would reject
- [ ] 7. Only then set ok=true
```

## Mandatory camera set (≥6)

| View | Purpose |
|---|---|
| Exterior SW | Corner junction + entry |
| Exterior NE | Opposite corner + fenestration |
| Corner close-up SW | Seam / gap proof |
| Stair approach eye-level | Entry to stair — **do not hide south wall** |
| Stair destination | Landing + L1 opening visible |
| Top / plan-ish | Rooms + stair well readable |

Optional: section / clipping when R3 available.

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Hide `L0_WallSouth` to “show” stair | Fake pass | Move camera inside clear volume; keep walls |
| Edge-butt cubes + gap_mm=0 | Seam still visible | Shell mesh or overlap bite ≥5 mm |
| Stddev-only PNG check | Blank vs ugly both can pass | Human Read |
| Claiming Burj / high-rise | Roadmap violation | Crash syllabus graduate first |

## Egress / fire geometry (optional gates)

Enable only when the experiment **claims** fire-stair / multi-exit / مبحث ۳ geometry — see `knowledge/18-mabahhes-melli/from-code-to-3d-zero-to-100.md`. Do **not** invent smoke or FRR PASS.

```
- [ ] Named egress path readable: Entry → corridor/stair → exit → public-way Empty
- [ ] Stair approach clear (existing ≥1.2 m gate) not blocked
- [ ] If “enclosed exit stair” claimed: shaft walls present; door into shaft readable
- [ ] Mid پاگرد / clear width when story rise needs it (domains 14 + مبحث ۴)
- [ ] Never claim “مبحث ۳ compliant” from PNGs alone
```

## Related skills

- Walls/units: `design-blender-fundamentals`
- Plans: `design-villa-to-lowrise-plans`
- Stairs: `design-stairs-landings-guards`
- Adapter: `design-daedalus-blender-adapter`
- Code→3D: `knowledge/18-mabahhes-melli/from-code-to-3d-zero-to-100.md`
