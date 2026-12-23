---
name: hall-zaha-hadid-guangzhou
description: Interior design of a ballet/opera hall in the manner of Zaha Hadid Architects' Guangzhou Opera House: seamless folded glass-fibre-reinforced gypsum (GRG) shell, asymmetric flowing balcony terraces, a field of small point lights. Use with ballet-hall-interior when the user asks for Zaha Hadid, Guangzhou, fluid or parametric halls.
---
# Zaha Hadid Architects — Guangzhou Opera House, main auditorium

## What the reference is (verified)
- Opened 2010. Main auditorium **1,800 seats** (plus a 400-seat multipurpose
  hall).
- The auditorium is lined with **moulded glass-fibre reinforced gypsum (GRG)**
  panels forming a **folded, flowing surface**; custom GFRC units continue the
  "language of fluidity and seamlessness".
- Acoustics: **Marshall Day Acoustics**; theatre consultant ENFI.
- Widely documented features (not re-verified here, treat as interpretation):
  asymmetric balconies that flow into the walls, warm gold-tinted surfaces, and
  thousands of small ceiling lights like a starfield.
Sources: Dezeen; World Construction Network; ArchitectureLab.

## Design DNA
1. **No joints, no edges**: wall, balcony front, soffit and ceiling are one
   continuous surface. Lines flow toward the stage.
2. **Asymmetry with balance**: the two sides differ, but the acoustic and
   sightline performance is equal (check both sides).
3. **Surface as acoustics**: the folds are diffusers; their curvature is
   tuned, not decorative.
4. **Light as a field**: hundreds of tiny points across the ceiling; no
   chandelier, no visible fixtures.

## Tokens
| Token | Value | Use |
|---|---|---|
| GRG gold | #CDB48A (satin, roughness 0.35) | shell |
| GRG pale | #E9DEC9 | upper ceiling |
| Seat | #3E2D24 | seats |
| Starfield | #FFF6E5 emissive Ø 25 mm | ceiling points, density 1 per 0.8 m² |
| Shadow line | #2A2018 | stair nosings, gaps |

## Geometry preset
```
style=guangzhou
plan=asym_flow          ; left and right terraces offset by 1–1.5 m in height and plan
balconies=2_flowing     ; terraces that rise and wrap, merging into the side walls
front_profile=fold      ; S-curve section 1.0–1.4 m, varies along the curve
wall=folded_shell       ; lofted bands (NURBS approximated by many planar strips)
ceiling=starfield
proscenium=dissolved    ; the shell folds inward to frame the stage, no separate frame
```

## Revit specifics
- Build the shell as DirectShape strips (lofted bands between curves) —
  20–40 strips per side keeps the curve smooth; or Mass + "Wall by face".
- Check every seat's sightline on **both** sides — asymmetry hides bad seats.

## Self-critique questions
- Is there any visible joint or straight edge that breaks the flow?
- Are the folds still readable when the house light is at 30%?
