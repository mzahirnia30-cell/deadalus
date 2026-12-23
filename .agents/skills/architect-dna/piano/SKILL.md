---
name: architect-dna-piano
description: >-
  Designs in the real doctrine of Renzo Piano (Pritzker 1998). Use when a
  brief mentions piano / renzo piano / پیانو or when the architect param is piano.
  Facade: Layered tech brise-soleil. Massing: bar, terraced.
---

# Renzo Piano — Design DNA (Pritzker 1998)

**Dataset:** `revit-design-mcp/data/architects.json#piano` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Renzo Piano's rule |
|---|---|
| Facade system | Layered tech brise-soleil (openness 50%) |
| Wall type | curtain-wall |
| Massing bias | bar, terraced |
| Envelope ratio | 1.3 (w:d proportion the engine targets) |
| Materials | steel, glass, timber |
| Light strategy | sawtooth roofs and louvers tuning daylight like an instrument |
| FA keywords | فناوری سبک، نورگیر، سقف اره‌ای، ساخت نمایش‌داده |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Centre Pompidou | 1977 | 103305 m² |
| Fondation Beyeler | 1997 | 4000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Renzo`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک پیانو`

The engine detects the alias inside the brief or takes `architect: 'piano'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Lightness as ethic: displayed structure, tuned daylight, roofs that harvest light; craft at every joint.
