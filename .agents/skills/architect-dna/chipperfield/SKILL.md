---
name: architect-dna-chipperfield
description: >-
  Designs in the real doctrine of David Chipperfield (Pritzker 2021). Use when a
  brief mentions chipperfield / david chipperfield / چیپرفیلد or when the architect param is chipperfield.
  Facade: Restrained stone colonnade. Massing: courtyard, bar.
---

# David Chipperfield — Design DNA (Pritzker 2021)

**Dataset:** `revit-design-mcp/data/architects.json#chipperfield` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | David Chipperfield's rule |
|---|---|
| Facade system | Restrained stone colonnade (openness 30%) |
| Wall type | masonry |
| Massing bias | courtyard, bar |
| Envelope ratio | 1 (w:d proportion the engine targets) |
| Materials | stone, concrete, timber |
| Light strategy | top-lit galleries; calm even daylight from courtyards |
| FA keywords | سنگ، خویشتن‌داری، کلاسیک مدرن، حیاط |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Neues Museum | 2009 | 20500 m² |
| Amorepacific Headquarters | 2017 | 157000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of David`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک چیپرفیلد`

The engine detects the alias inside the brief or takes `architect: 'chipperfield'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Restrained monumental calm; gridded stone orders; the room, not the gesture, is the subject.
