---
name: hall-herzog-de-meuron-elbphilharmonie
description: Interior design of a hall in the manner of Herzog & de Meuron's Elbphilharmonie Grand Hall (Hamburg): a parametric acoustic "white skin" of thousands of gypsum-fibre panels with cut cells, terraces that bring every seat close, a reflector over the stage. Use with ballet-hall-interior when the user asks for Herzog & de Meuron, Elbphilharmonie, parametric acoustic surfaces or a white hall; adapt the vineyard idea to a proscenium stage for ballet.
---
# Herzog & de Meuron — Elbphilharmonie, Grand Hall

## What the reference is (verified)
- Opened 2017. **2,100 seats** in a **vineyard** layout: terraces rising
  around a central stage.
- The **"white skin"**: **about 10,000 gypsum-fibre panels** covering walls and
  ceiling; their milled cells scatter sound through the room.
- A large **reflector** hangs over the stage (organ registers integrated).
- Acoustician **Yasuhisa Toyota**; no seat is more than **30 m** from the
  conductor.
Sources: elbphilharmonie.de; Brüel & Kjær; urbanNext.

## Adaptation for ballet (important)
Ballet needs a **proscenium stage and a pit**, not a central stage. Keep the
two transferable ideas:
1. **Terraces instead of balconies**: break the seating into tilted vineyard
   terraces that wrap the front of the room, so seats are close and each
   terrace has its own wall (useful early reflections).
2. **A parametric acoustic skin**: every wall panel is unique; cell depth and
   density vary with acoustic need (deeper/denser near the pit and stage,
   flatter where reflection is wanted).

## Tokens
| Token | Value | Use |
|---|---|---|
| White skin | #EFEDE8 (matte) | all walls and ceiling |
| Cell shadow | #CFCAC0 | inside the cells (rendered by geometry) |
| Oak terrace | #B8875A | terrace floors and steps |
| Seat | #2C2B33 | seats |
| Reflector | #F7F5F0 | stage reflector |

## Geometry preset
```
style=elbphil
plan=vineyard_front    ; 6–10 terraces in two rings, each tilted 5–15 deg toward the stage
balconies=terraces
wall=cell_skin         ; panels ~1.2 x 1.2 m, cells Ø 40–160 mm, depth 10–50 mm, density from an acoustic map
ceiling=cell_skin+reflector  ; convex reflector over the apron/pit
proscenium=skin_folded
```

## Revit specifics
- Generate panels as DirectShape tiles with circular pocket arrays; for
  rendering speed, model cells only on the visible inner surfaces and use a
  normal-map material elsewhere.
- Store each panel's cell density as a parameter so it can be scheduled
  (`DAE_cell_density`).

## Self-critique questions
- Is the skin variation driven by acoustics (near pit vs. rear), not random?
- Do terraces leave the stage floor visible from every seat?
