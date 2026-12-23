---
name: hall-snohetta-oslo
description: Interior design of a ballet/opera hall in the manner of Snøhetta's main auditorium at the Oslo Opera House (Norwegian National Opera and Ballet): warm oak horseshoe, one crystal chandelier, calm Nordic restraint. Use with ballet-hall-interior when the user asks for a Snøhetta / Oslo / Nordic wood hall.
---
# Snøhetta — Oslo Opera House main auditorium

## What the reference is (verified)
- Home of the Norwegian National Opera and Ballet; opened 2008.
- Main auditorium: **1,364 seats**, classical **horseshoe**.
- Walls, floors and balcony fronts in **oak** — a warm wooden interior set
  against the white stone and glass of the building ("the wave wall" and the
  white roof landscape outside).
- An oval **chandelier of about 5,800 hand-made crystals**.
- Stage 16 m wide and 40 m deep; seat-back libretto screens.
- In the foyer, Olafur Eliasson's perforated wall with hexagonal openings, lit
  from behind.
Sources: Wikipedia "Oslo Opera House"; architecturenorway.no; archello.

## Design DNA (interpretation for a new hall)
1. **Contrast of worlds**: cool white/grey outside the hall, a warm wooden
   instrument inside. The doors are the threshold — the colour shift is the drama.
2. **One material, many scales**: oak on floor, walls, balcony fronts and seat
   frames. No second "feature" material competes.
3. **Balcony fronts as continuous, softly curved timber bands**; the curve is
   calm and classical (true horseshoe), not expressive.
4. **Light**: one oval crystal chandelier is the only ornament; house light
   otherwise hidden (under balcony soffits, at step nosings).
5. **Restraint**: no gold, no pattern, no colour except the seat fabric.

## Tokens
| Token | Value | Use |
|---|---|---|
| Oak warm | #8A5A34 | wall lining, balcony fronts (stained, matte, low sheen) |
| Oak floor | #6E4528 | stepped floors, stage apron edge |
| Seat fabric | #3B2A2A (deep aubergine-brown) | seats |
| Brass dim | #B08D57 | handrails only |
| Shadow | #1E1712 | gaps, recesses, stage portal |
| Crystal | #F3F1EA, transparency 0.6 | chandelier elements |

## Geometry preset (hall_interior.cs)
```
style=oslo
plan=horseshoe        ; horseshoe radius = 0.55 x hall width, straight arms to the proscenium
balconies=3           ; each tier set back 0.6 m from the one below
front_profile=band    ; vertical timber band 1.1 m high, 120 mm convex bulge
wall=vertical_battens ; oak battens 60x40 @ 120 mm with absorbent behind only on rear wall
ceiling=shallow_dome+chandelier ; oval chandelier 6 x 4 m, crystals as small spheres on rings
proscenium=dark_frame ; 1.2 m deep dark portal, no ornament
stall_floor=oak
```

## Revit specifics
- Batten walls: one wall type with a 40 mm "Oak warm" finish + DirectShape
  battens in the zone `DAE_HALL:wall` (or curtain wall with mullions as battens
  — faster, schedulable).
- Chandelier: DirectShape of 6–8 concentric oval rings of small spheres
  (Ø 60–80 mm), material "Crystal"; place a few point lights for rendering.
- Keep all oak materials in one family of colours (±10% value) — a mismatch of
  oak tones is the most visible mistake in renders.

## Self-critique questions
- Does the room read as **one** wooden instrument from the rear balcony?
- Is the chandelier the only bright object when the house is lit?
- Would a dancer's feet be visible from the last row of the top balcony?
