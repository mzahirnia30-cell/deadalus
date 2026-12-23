---
name: design-site-plan
description: >-
  Designs an architectural site plan (سایت پلان): north, lot, access, setbacks,
  orientation, outdoor rooms, and building footprint — not a leftover lawn.
  Use for سایت پلان, site plan, setbacks, sun path, lot layout, or when a
  villa is placed with no context. Does not invent municipal millimetres or
  claim zoning approval.
---

# Design — Site plan (سایت پلان)

**Section:** S1 of `design-architecture-drawing-set`  
**Knowledge:** `knowledge/13-building-design/site-landscape-urban-context.md`, `knowledge/04-architecture/street-width-and-setbacks.md`, `knowledge/04-architecture/nowshahr-caspian-climate-villa-cues.md`  
**Typical ISO 5455 paper:** 1:200 or 1:500 (villa/lot). Confirm via `architectural-scale-from-measured-plans.md`.  
**Hands:** Revit site/plot only if plugin up **and** you hold chunk_lock. Otherwise JSON + diagram.

## When to use

- Any building that claims to sit on a lot.
- Before freezing the floor-plan footprint.
- Caspian / Nowshahr briefs (wind, rain, humidity as **cues**, not code mm).

**Not** for planting photoreal, Dubai masterplan, or municipal permit stamps.

## Procedure

```
- [ ] 1. North arrow + drawing scale (ISO 5455 series). No scale = FAIL_CLOSED
- [ ] 2. Property / lot rectangle (or surveyed polygon). Label extents in millimetres
- [ ] 3. Access: street side, pedestrian entry, vehicle if claimed — one primary approach
- [ ] 4. Name setbacks as *hypotheses* (front/side/rear). Cite street-width knowledge.
        Do not invent مبحث millimetres (CF-01)
- [ ] 5. Orientation: which face to sun / view / rain. For نوشهر, loggia ≠ open north cube
- [ ] 6. Outdoor rooms: court, terrace, parking pad — designed, not leftover
- [ ] 7. Building footprint aligned to S2 plan (±1 cm when both exist)
- [ ] 8. Neighbours / street width if urban context is claimed
- [ ] 9. Landscape as structure (trees, shade) not a green fill
- [ ] 10. Eye: plan-north readable; camera does not crop the lot into a floating villa
```

## Must show on the sheet

| Element | Why |
|---|---|
| North | Orientation is a design act |
| Scale bar | CF-SCALE-01 — not a luxury collage |
| Footprint | Site without building is a map; building without site is a box |
| Entry from street | Hierarchy starts off the lot |
| Dimensioned setbacks | Named, even if hypothesis mm |

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Lawn after footprint freeze | Landscape leftover | Site first |
| Villa at world origin with no lot | Fake site | Draw lot + north |
| Invented ضوابط mm | CF-01 | Hypothesis + source |
| Aerial beauty render as site plan | Wrong drawing type | Orthographic site plan |
| Smash other villas on the same model | Studio lock | Live L at x=130000 only |

## After this sheet

Load `design-floor-plan`. Footprint must match. Then section + elevation.
---
