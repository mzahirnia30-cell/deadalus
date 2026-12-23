---
name: architect-dna-foster
description: >-
  Designs in the real doctrine of Norman Foster (Pritzker 1999). Use when a
  brief mentions foster / norman foster / فاستر or when the architect param is foster.
  Facade: High-tech glazed envelope. Massing: tower, atrium-bar.
---

# Norman Foster — Design DNA (Pritzker 1999)

**Dataset:** `revit-design-mcp/data/architects.json#foster` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Norman Foster's rule |
|---|---|
| Facade system | High-tech glazed envelope (openness 70%) |
| Wall type | curtain-wall |
| Massing bias | tower, atrium-bar |
| Envelope ratio | 1.25 (w:d proportion the engine targets) |
| Materials | steel, glass, aluminium |
| Light strategy | atria and light-wells pull daylight deep into deep plans |
| FA keywords | های‌تک، آتریوم، بهینه، پرده شیشه |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| 30 St Mary Axe (Gherkin) | 2004 | 47000 m² |
| Hongkong and Shanghai Bank | 1985 | 99000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Norman`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک فاستر`

The engine detects the alias inside the brief or takes `architect: 'foster'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

High-tech determinism: serviced atria, diagrid efficiency, daylight carried to the core by section design.
