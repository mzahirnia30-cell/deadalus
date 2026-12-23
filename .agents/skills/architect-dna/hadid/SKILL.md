---
name: architect-dna-hadid
description: >-
  Designs in the real doctrine of Zaha Hadid (Pritzker 2004). Use when a
  brief mentions hadid / zaha / zaha hadid or when the architect param is hadid.
  Facade: Continuous fluid envelope. Massing: terraced, bar.
---

# Zaha Hadid — Design DNA (Pritzker 2004)

**Dataset:** `revit-design-mcp/data/architects.json#hadid` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Zaha Hadid's rule |
|---|---|
| Facade system | Continuous fluid envelope (openness 68%) |
| Wall type | curtain-wall |
| Massing bias | terraced, bar |
| Envelope ratio | 1.45 (w:d proportion the engine targets) |
| Materials | gfrc, steel, glass |
| Light strategy | continuous strip glazing following flow lines; no corner columns |
| FA keywords | فرم سیال، منحنی، پویا، آینده‌نگر |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Heydar Aliyev Center | 2012 | 57500 m² |
| MAXXI | 2009 | 27000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Zaha`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک زها`

The engine detects the alias inside the brief or takes `architect: 'hadid'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Fluid, vectorial massing; the plan's lines continue into the facade; dissolved corners; dynamic oblique geometry.
