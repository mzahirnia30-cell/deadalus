---
name: hall-diamond-schmitt-mariinsky
description: Interior design of a ballet/opera hall in the manner of Diamond Schmitt Architects (Mariinsky II in St Petersburg, Four Seasons Centre in Toronto — homes of ballet companies): modern classical horseshoe, warm gold/brown wood and plaster, cool blue-grey seats, sparkling balcony-front lights, a central double box, backlit amber onyx. Use with ballet-hall-interior when the user asks for Diamond Schmitt, Mariinsky or a modern-classical ballet house.
---
# Diamond Schmitt — Mariinsky II (and Four Seasons Centre)

## What the reference is (verified)
- Mariinsky II, St Petersburg, opened 2013 — second stage of the Mariinsky
  Opera and Ballet.
- **About 2,000 seats**, traditional **horseshoe**, clear view from every seat.
- **Three balconies**; small **sparkling lights on the balcony fronts** recall
  the candelabra of old Russian theatres.
- A **two-storey central box** facing the stage (the historic "Tsar's box").
- Palette: **warm gold and brown** on wood and plaster, seats in a **cooler
  blue-grey** fabric.
- A large **backlit amber onyx** wall marks the auditorium edge and makes the
  foyer glow — "Russian classical opulence without the typical red and gold"
  (Jack Diamond).
- The firm's Four Seasons Centre (Toronto, 2006) for the Canadian Opera
  Company and National Ballet of Canada was the reason Gergiev invited them.
Sources: urbantoronto.ca (2013); archilovers; Azure.

## Design DNA
1. **Classical bones, modern skin**: horseshoe, tiers, central box — but
   smooth, abstracted surfaces, no carving.
2. **Warm room, cool seats**: the seat colour is the complement of the room;
   the full house looks different from the empty house.
3. **Points of light on every balcony front** — a modern candelabra.
4. **One glowing stone surface** (onyx) between foyer and hall.

## Tokens
| Token | Value | Use |
|---|---|---|
| Honey wood | #B07A3E | balcony fronts, wall panels (curved, smooth) |
| Gilded plaster | #D2B07A (low metallic) | soffits, proscenium |
| Seat blue-grey | #5E6F86 | seats |
| Onyx amber | #E2A35A emissive, translucency | foyer wall / box walls |
| Sparkle | #FFF1D6 emissive Ø 30 mm | balcony-front points @ 400 mm |

## Geometry preset
```
style=mariinsky
plan=horseshoe
balconies=3
front_profile=smooth_curved  ; 1.0 m high, gently convex, light points in one row
central_box=double           ; 2-storey box at the rear axis, 6–8 m wide
wall=curved_panels           ; large smooth timber panels with shadow gaps 20 mm
ceiling=ring_reflector       ; shallow ring with acoustic reflector segments, lighting bridges hidden
onyx=foyer_wall
proscenium=gilded_frame_simple
```

## Self-critique questions
- Is the horseshoe tight enough that the top balcony is still close?
- Do the balcony light points read as one rhythm (equal spacing, same height)?
