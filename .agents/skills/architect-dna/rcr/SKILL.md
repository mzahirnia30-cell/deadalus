---
name: architect-dna-rcr
description: >-
  Designs in the real doctrine of RCR Arquitectes (Pritzker 2017). Use when a
  brief mentions rcr / rcr arquitectes / آر سی آر or when the architect param is rcr.
  Facade: Perforated weathering-steel lattice. Massing: bar, courtyard.
---

# RCR Arquitectes — Design DNA (Pritzker 2017)

**Dataset:** `revit-design-mcp/data/architects.json#rcr` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | RCR Arquitectes's rule |
|---|---|
| Facade system | Perforated weathering-steel lattice (openness 42%) |
| Wall type | steel-lattice |
| Massing bias | bar, courtyard |
| Envelope ratio | 1.2 (w:d proportion the engine targets) |
| Materials | steel, glass, stone |
| Light strategy | dappled through perforated steel; landscape seeps between volumes |
| FA keywords | فولاد کورتن، مشبک، منظره، مرز مبهم |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Rowing Pavilion Banyoles | 2005 | 1500 m² |
| Soulages Museum | 2014 | 2700 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of RCR`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک آر سی آر`

The engine detects the alias inside the brief or takes `architect: 'rcr'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Corten lattices dissolve the boundary between landscape and room; gravity-defying slender steel; shadow as texture.
