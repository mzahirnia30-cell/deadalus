---
name: architect-dna-koolhaas
description: >-
  Designs in the real doctrine of Rem Koolhaas / OMA (Pritzker 2000). Use when a
  brief mentions koolhaas / oma / rem koolhaas or when the architect param is koolhaas.
  Facade: Program-driven curtain wall. Massing: tower, bar.
---

# Rem Koolhaas / OMA — Design DNA (Pritzker 2000)

**Dataset:** `revit-design-mcp/data/architects.json#koolhaas` · **Engine hook:** `architect` param on `design_from_prompt`

## Doctrine (what the engine applies)

| Axis | Rem Koolhaas / OMA's rule |
|---|---|
| Facade system | Program-driven curtain wall (openness 72%) |
| Wall type | curtain-wall |
| Massing bias | tower, bar |
| Envelope ratio | 1.2 (w:d proportion the engine targets) |
| Materials | steel, glass, concrete |
| Light strategy | maximum envelope openness; the section, not the plan, carries the concept |
| FA keywords | برنامه متفاوت، برش عرضی، هرج‌ومرج، برج |

## Key works (real data)

| Work | Year | Area |
|---|---|---|
| CCTV Headquarters | 2012 | 473000 m² |
| Casa da Música | 2005 | 22000 m² |

## How to use in a brief

- EN: `two-storey villa 250 m2 in the style of Rem`
- FA: `ویلا دوطبقه ۲۵۰ متر به سبک کولهاس`

The engine detects the alias inside the brief or takes `architect: 'koolhaas'` directly;
the generated concept carries `architectDna` (wall type, materials, light) and the
executable Revit plan is shaped by the doctrine above.

## Notes

Program stacked as a diagram; envelope is a straight projection of stacked program; circulation engineered as continuous loop.
