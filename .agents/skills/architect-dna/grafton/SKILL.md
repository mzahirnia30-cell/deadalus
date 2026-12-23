---
name: architect-dna-grafton
description: >-
  Designs in the real doctrine of Grafton Architects (Pritzker 2020). Use when a
  brief mentions grafton / grafton architects / گرافتون or when the architect param is grafton.
  Facade: Robust brick earth mass. Massing: courtyard, bar.
---

# Grafton Architects — Design DNA (Pritzker 2020)

**Dataset:** `revit-design-mcp/data/architects.json#grafton` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Grafton Architects's rule |
|---|---|
| Facade system | Robust brick earth mass (openness 35%) |
| Wall type | masonry |
| Massing bias | courtyard, bar |
| Envelope ratio | 1.1 (w:d proportion the engine targets) |
| Materials | brick, concrete, limestone |
| Light strategy | deep section becomes a vertical campus; sky rooms and light shafts |
| FA keywords | آجر، سختی زمین، دانشگاه، برش عمقی |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Universidad Católica Innovation Center | 2014 | 14500 m² |
| UTEC Lima | 2015 | 37000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Grafton`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک گرافتون`

The engine detects the alias inside the brief or takes `architect: 'grafton'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Geology of the city made architectural: heavy masonry shells, deep sections, public ground pulled upward.
