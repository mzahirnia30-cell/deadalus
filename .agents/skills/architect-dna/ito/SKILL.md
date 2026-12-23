---
name: architect-dna-ito
description: >-
  Designs in the real doctrine of Toyo Ito (Pritzker 2013). Use when a
  brief mentions ito / toyo ito / ایتو or when the architect param is ito.
  Facade: Organic white lattice. Massing: bar, courtyard.
---

# Toyo Ito — Design DNA (Pritzker 2013)

**Dataset:** `revit-design-mcp/data/architects.json#ito` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Toyo Ito's rule |
|---|---|
| Facade system | Organic white lattice (openness 62%) |
| Wall type | curtain-wall |
| Massing bias | bar, courtyard |
| Envelope ratio | 1.35 (w:d proportion the engine targets) |
| Materials | white-steel, glass, aluminium |
| Light strategy | lattice structure itself filters the sky; wind and light move through |
| FA keywords | ارگانیک، باد، شبکه سفید، سیال |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Sendai Mediatheque | 2001 | 21582 m² |
| Tama Art University Library | 2007 | 5486 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Toyo`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک ایتو`

The engine detects the alias inside the brief or takes `architect: 'ito'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Structural lattices as atmosphere; flow of wind and light; lightness with organic order.
