---
name: architect-dna-sanaa
description: >-
  Designs in the real doctrine of SANAA (Sejima + Nishizawa) (Pritzker 2010). Use when a
  brief mentions sanaa / sejima / nishizawa or when the architect param is sanaa.
  Facade: Uniform white translucency. Massing: bar, courtyard.
---

# SANAA (Sejima + Nishizawa) — Design DNA (Pritzker 2010)

**Dataset:** `revit-design-mcp/data/architects.json#sanaa` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | SANAA (Sejima + Nishizawa)'s rule |
|---|---|
| Facade system | Uniform white translucency (openness 70%) |
| Wall type | curtain-wall |
| Massing bias | bar, courtyard |
| Envelope ratio | 1.65 (w:d proportion the engine targets) |
| Materials | white-steel, glass, acrylic |
| Light strategy | diffuse, shadowless; even light is the material of the plan |
| FA keywords | سفید، شفافیت، سبکی، معمولی متفاوت |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| 21st Century Museum, Kanazawa | 2004 | 14847 m² |
| Rolex Learning Center | 2010 | 20000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of SANAA`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک سانا`

The engine detects the alias inside the brief or takes `architect: 'sanaa'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Thin, wide, democratic plans; equal-height spaces; white steel; circles of program inside an even envelope.
