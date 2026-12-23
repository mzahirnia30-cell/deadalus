---
name: hall-persian-roudaki
description: Interior design of a ballet/opera hall in a contemporary Persian manner, rooted in Tehran's Roudaki (Vahdat) Hall by Eugene Aftandilian — home of the Iranian National Ballet from 1967 — and in Persian geometry: horseshoe of Vienna lineage, muqarnas and girih as acoustic diffusers, a miniature-painting curtain. Use with ballet-hall-interior when the user asks for an Iranian/Persian hall or a hall in Iran.
---
# Persian lyric theatre — after Roudaki (Vahdat) Hall, Tehran

## What the reference is (verified)
- Roudaki Hall (today Vahdat Hall), Tehran, architect **Eugene Aftandilian**,
  built 1957–1967, opened 26 October 1967; design influenced by the **Vienna
  State Opera**.
- Home of the **Iranian National Ballet Company** (founded 1958) from 1967
  until 1979.
- Two tiers of boxes and balconies; revolving and moving stages; a stage with
  three levels.
- The main curtain shows a **phoenix rising from the ashes in Persian
  miniature style**.
Sources: Wikipedia "Vahdat Hall"; Tehran Times.

## Design DNA (contemporary reading)
1. **Horseshoe with boxes** — the European lyric type Aftandilian used, kept for
   its short distances.
2. **Geometry that works**: muqarnas (stalactite vaulting) becomes the ceiling
   diffuser; girih panels become the wall diffusers and grilles for air and
   light. Depth and size are tuned for acoustics, not copied from a mosque.
3. **Brick and wood warmth**: Persian brick (khesht) tones and walnut, with
   turquoise only as a small accent.
4. **The curtain is the artwork**: one large miniature-painting curtain — the
   room around it stays quiet.
5. **Light through pattern**: lights hidden behind girih screens, like sun
   through an orosi window.

## Tokens
| Token | Value | Use |
|---|---|---|
| Walnut | #5B3A26 | balcony fronts, boxes |
| Brick khesht | #B9875E | side walls (acoustic brick, raked joints) |
| Plaster gach | #E8DCC6 | muqarnas ceiling |
| Turquoise | #2E8B8B | small accents (box interiors, signage) |
| Lapis | #23305A | seats |
| Gold | #C8A24C | curtain trim only |

## Geometry preset
```
style=persian
plan=horseshoe
balconies=2 + boxes          ; boxes on the horseshoe arms, 2 tiers
front_profile=girih_screen   ; walnut front with a pierced girih band, lit from behind
wall=brick_diffuse           ; brick with projecting headers (QRD-like) near the pit
ceiling=muqarnas             ; tiered cells, 3–5 levels, central oculus with chandelier ring
proscenium=pishtaq_frame     ; tall rectangular frame like an iwan pishtaq, plain plaster
curtain=miniature_phoenix    ; image material on the curtain (original artwork, not a copy)
```

## Self-critique questions
- Does the geometry feel Persian without being a mosque?
- Is turquoise used in at most two places?
- Is the curtain artwork original (do not reproduce an existing painting)?
