---
name: architect-dna-nouvel
description: >-
  Designs in the real doctrine of Jean Nouvel (Pritzker 2008). Use when a
  brief mentions nouvel / jean nouvel / نوول or when the architect param is nouvel.
  Facade: Contextual filter mesh. Massing: courtyard, bar.
---

# Jean Nouvel — Design DNA (Pritzker 2008)

**Dataset:** `revit-design-mcp/data/architects.json#nouvel` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Jean Nouvel's rule |
|---|---|
| Facade system | Contextual filter mesh (openness 38%) |
| Wall type | curtain-wall |
| Massing bias | courtyard, bar |
| Envelope ratio | 1.15 (w:d proportion the engine targets) |
| Materials | steel, glass, mesh |
| Light strategy | facade as a filter or mashrabiya; light arrives already composed |
| FA keywords | زمینه، فیلتر نور، مش، غیبت و حضور |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Institut du Monde Arabe | 1987 | 17000 m² |
| Louvre Abu Dhabi | 2017 | 97000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Jean`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک نوول`

The engine detects the alias inside the brief or takes `architect: 'nouvel'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Every project specific to its place; envelopes filter climate and culture; light always staged through a device.
