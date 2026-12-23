---
name: hall-henning-larsen-copenhagen
description: Interior design of a ballet/opera hall in the manner of Henning Larsen's Royal Danish Opera (Copenhagen): balconies as one continuous piece of maple furniture, 24-carat gold-leaf ceiling with a grid of point lights, acoustic reliefs as ornament. Use with ballet-hall-interior when the user asks for Henning Larsen / Copenhagen / gold ceiling.
---
# Henning Larsen — Royal Danish Opera, Large Auditorium

## What the reference is (verified)
- Opened 2005. **Classical horseshoe**; **four balconies that form one
  continuous piece of furniture** running toward the stage front — the
  audience can see and be seen.
- **1,400–1,800 seats** depending on the size of the orchestra pit; velour
  seats in the Royal Danish Theatre tradition.
- **Stained maple** on the auditorium's outer shell (seen from the foyer as a
  great wooden "instrument"), continued in balcony cladding and rear walls;
  **smoked oak** floor.
- Ceiling: **24-carat gold leaf** with a **grid of light spots** — a starry sky.
- **Conical balcony fronts** with light in horizontal recesses; small spots
  under the balconies; horizontal recesses and reliefs on rear walls, box walls
  and balcony fronts sized for both decoration and acoustics.
Sources: archello "Opera Copenhagen"; VisitCopenhagen.

## Design DNA
1. **Furniture, not architecture**: balconies are drawn as one continuous
   ribbon that wraps the room and steps down toward the stage.
2. **Ornament = acoustics**: every relief, groove and recess has an acoustic
   job (diffusion). Draw it as a rhythm of horizontal lines.
3. **Gold above, wood around, dark below**: gold ceiling, honey maple walls,
   smoked oak floor.
4. **Light lives in the furniture**: lines in the balcony fronts, a field of
   points in the ceiling. No chandelier.

## Tokens
| Token | Value | Use |
|---|---|---|
| Maple honey | #C68A4A | balcony cladding, rear walls |
| Gold leaf | #C9A24A (metallic, roughness 0.25) | ceiling |
| Smoked oak | #4A3426 | floors, steps |
| Velour | #5C1F24 (deep red) or #2E2A4F (night blue) — choose one | seats |
| Light line | #FFE2B0 emissive | recesses in balcony fronts |

## Geometry preset
```
style=copenhagen
plan=horseshoe
balconies=4
front_profile=conical      ; front leans out 8–10 deg, 900 mm high, 2 horizontal light recesses 40 mm
continuity=ribbon          ; tiers join into one surface that steps toward the stage
wall=horizontal_reliefs    ; grooves 30 mm deep @ 150–300 mm varying rhythm
ceiling=gold_grid_lights   ; flat-ish shallow vault, point lights on a 1.2 m grid, slight random jitter
proscenium=wood_continuous ; the ribbon ends as the proscenium side walls
```

## Revit specifics
- Balcony ribbon: sweep a front profile along the tier curve as DirectShape
  (one per tier), then a connecting ramp segment near the stage.
- Reliefs: wall type with layered finish + DirectShape grooves, or a curtain
  panel pattern with horizontal mullions.
- Ceiling lights: family of point lights or DirectShape discs with an emissive
  material (for Enscape/Unreal), placed on a jittered grid.

## Self-critique questions
- Does the eye follow one balcony line from the rear to the stage?
- Is the gold calm (one surface) rather than everywhere?
