---
name: hall-jean-nouvel-lyon
description: Interior design of a ballet/opera hall in the manner of Jean Nouvel's Opéra de Lyon (home of the Ballet de l'Opéra de Lyon): a black wood-and-leather instrument, six identical stacked balconies facing the stage, darkness as the frame and light as the event. Use with ballet-hall-interior when the user asks for Jean Nouvel, Lyon, a black hall or a dramatic dark interior.
---
# Ateliers Jean Nouvel — Opéra de Lyon

## What the reference is (verified)
- Re-made 1986–1993 inside the 19th-century opera house.
- The auditorium is a **massive, smooth, black envelope** that seems to float
  about 30 m above the foyer.
- A **wood-and-leather** enclosure, compared by the architect to a fine
  stringed instrument.
- Seats increased from 900 to **1,300**; **six identical balconies stacked in a
  frontal arrangement** so every seat has a similar view.
- The hall keeps the warm feeling of an Italian theatre; it is the only part of
  the building treated decoratively.
- Red light lines in the glass vault's purlins (Yann Kersalé) — outside the hall.
Sources: jeannouvel.com; Domus archive.

## Design DNA
1. **Black is the frame**: all surfaces near-black so the stage is the only
   lit object; the audience disappears.
2. **Repetition as dignity**: identical stacked balcony tiers, one module
   repeated.
3. **Leather and wood under the hand**: tactile materials at arm's reach
   (rails, fronts, seat backs) — luxury you touch, not see.
4. **Light as an event**: thin lines of light (gold or red) that switch off for
   the performance.

## Tokens
| Token | Value | Use |
|---|---|---|
| Black lacquer wood | #141214 (gloss 0.3) | walls, balcony fronts |
| Leather | #2B1A14 | rails, front padding |
| Seat | #1A1A1E or #5A1414 | seats (choose one) |
| Gold line | #D4A64A emissive 10 mm | under each balcony front |
| Stage portal | #000000 | proscenium |

## Geometry preset
```
style=lyon
plan=frontal_stack     ; shallow U, tiers mostly parallel to the stage
balconies=6            ; low tiers, 2–3 rows each, identical module
front_profile=leather_band ; 0.9 m, flat with padded leather top rail
wall=black_smooth
ceiling=black_vault    ; dark vault, lighting bridges hidden in slots
proscenium=black_void
light=gold_lines
```

## Self-critique questions
- With house lights at 30%, is the stage the only thing you see?
- Do six tiers still meet the C-value and the 35° rake limit?
