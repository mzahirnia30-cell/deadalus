---
name: architect-dna-siza
description: >-
  Designs in the real doctrine of Álvaro Siza (Pritzker 1992). Use when a
  brief mentions siza / alvaro siza / سیزا or when the architect param is siza.
  Facade: Whitewash, precise punched voids. Massing: L, courtyard.
---

# Álvaro Siza — Design DNA (Pritzker 1992)

**Dataset:** `revit-design-mcp/data/architects.json#siza` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Álvaro Siza's rule |
|---|---|
| Facade system | Whitewash, precise punched voids (openness 28%) |
| Wall type | masonry |
| Massing bias | L, courtyard |
| Envelope ratio | 1.1 (w:d proportion the engine targets) |
| Materials | white-render, concrete, timber |
| Light strategy | deep reveals and skylights carved from thick white walls |
| FA keywords | سفید، مکان‌محور، نور بریده، لبه |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Boa Nova Tea House | 1963 | 300 m² |
| Serralves Museum | 1997 | 10500 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Álvaro`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک سیزا`

The engine detects the alias inside the brief or takes `architect: 'siza'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Silent white volumes shaped by topography; windows as precise cuts; plan follows the land, never a grid.
