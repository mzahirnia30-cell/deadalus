---
name: architect-dna-ando
description: >-
  Designs in the real doctrine of Tadao Ando (Pritzker 1995). Use when a
  brief mentions ando / tadao ando / آندو or when the architect param is ando.
  Facade: Fair-faced concrete, punched openings. Massing: courtyard, bar.
---

# Tadao Ando — Design DNA (Pritzker 1995)

**Dataset:** `revit-design-mcp/data/architects.json#ando` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Tadao Ando's rule |
|---|---|
| Facade system | Fair-faced concrete, punched openings (openness 22%) |
| Wall type | concrete |
| Massing bias | courtyard, bar |
| Envelope ratio | 1.05 (w:d proportion the engine targets) |
| Materials | exposed-concrete, wood, glass |
| Light strategy | narrow slots and cross-walls; controlled northern light, darkness first |
| FA keywords | بتن اکسپوز، حیاط، سکوت، نور کنترل‌شده |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| Church of the Light | 1989 | 113 m² |
| Row House (Azuma) | 1976 | 65 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Tadao`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک آندو`

The engine detects the alias inside the brief or takes `architect: 'ando'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Smooth fair-faced concrete in geometric purity; introverted courtyards; light enters as a designed event, never as a default glass wall.
