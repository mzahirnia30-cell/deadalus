---
name: presentation-site-analysis
description: >-
  Doctoral-level site analysis + presentation method for healthcare buildings
  (neuroscience / stroke / rehab hospitals) — satellite sheets with computed
  scales, Lynch (MIT) mapping, McHarg overlay, climate (Kasmaei, Mahoney,
  Givoni), noise source–path–receiver chain, access isochrones, seismic
  isolation, SWOT→IFE/EFE→TOWS→QSPM, adjacency matrix, Space Syntax and 5W1H
  plan/section causation. Use for any architecture site-analysis deck,
  studio jury or PhD presentation.
---

# Presentation — Site Analysis (DAEDALUS method)

**Where it lives in the app:** DAEDALUS Studio → *Presentation · پرزنتیشن* (`/presentation`).
Edit data in `apps/daedalus-studio/src/renderer/presentation/data.ts`; slides in `slides.tsx`
(see the companion skill `presentation-deck-studio`).

## Non-negotiables (honesty rail)
1. Every number on a slide is **sourced, computed, or labelled «برآورد»** (`<Est />`).
2. Scale bars are **computed** (Web-Mercator m/px = cos φ · 2πR / (256·2^z)), never drawn by eye.
   Write the zoom, m/px and 1:N (screen) on every satellite sheet.
3. Schematic overlays (axes, zones) say «شماتیک»; real coordinates come from a cited source.
4. Contradictory sources are shown as a range, not averaged silently.
5. A case study is included only with **documentation links** (ArchDaily/architect/peer-reviewed).

## Slide sequence (one claim per slide, mostly charts)
| # | Question | Evidence | Chart |
|---|---|---|---|
| 1 | Why here? | beds/1000 vs norm | horizontal bar + reference line |
| 2 | Who lives here? | census, growth, density | line + stat tiles |
| 3 | What is the context? | satellite z13/z14 | SatelliteMap + scale |
| 4 | How is the city read? | Lynch: path/edge/district/node/landmark | overlays on satellite |
| 5 | Where NOT to build? | faults, slope, floodways (McHarg) | overlay zones |
| 6 | How fast can a stroke patient arrive? | rings/isochrones, metro, door-to-needle ≤ 60 min | rings + table |
| 7 | What is the climate? | monthly T, RH, rain, radiation | climograph |
| 8 | Wind + sun | wind frequency, computed sun path | wind rose + sun path |
| 9 | Form from climate | Kasmaei: south→SE, compact E–W, courtyard, mass | table + computed overhang ratio 1/tan(alt) |
| 10 | Noise | source level, −3 dB/doubling (line), barrier, façade Rw, WHO 30/40 dB night wards | decay lines + mitigation table |
| 11 | Programme | area per department | treemap |
| 12 | Relationships | adjacency 0–4 | matrix → bubble |
| 13 | Flows | acute / staff / visitor / service | flow ribbons |
| 14+ | Cases | satellite of each case + organisational diagram + 5W1H + lesson + docs | scatter m²/bed |
| — | Structure | base isolation (Adana: 1,512 TFP, ≈75% base-shear cut) | section detail |
| — | Strategy | IFE/EFE weighted SWOT → IE → TOWS (+ SWOT-AHP/SOAR/NOISE/PESTEL/QSPM) | radar + IE matrix |
| — | Plan | numbered schematic plan, 5W1H table per space | plan + table |
| — | Section | sun angles, noise path, isolation plane | section |
| — | Syntax | depth from entrance; public shallow, ICU/OR/EMU deep | justified graph |

## 5W1H causation for a plan element (template)
`What` (space) · `Who` (users/flows) · `Where` (position + adjacency) · `When` (time-criticality, 24h) · `Why` (clinical/engineering cause, cite) · `How` (dimensions, standard, detail).
Example: *ED* — Where: ground floor facing the arterial; Why: door-to-CT < 25 min; How: separate ambulance bay, CT < 30 m.

## Noise chain (hospital)
Source (highway L₀ at d₀) → distance (−3 dB per doubling, line source) → berm/barrier (8–15 dB, estimate) → building as barrier (parking/service block) → façade Rw 38–42 (laminated double glazing, sealed façade + mechanical ventilation) → room (NRC ≥ 0.8 ceilings, single rooms, alarm management).
Targets: WHO — wards 30 dB LAeq / 40 dB LAmax at night; treatment rooms 35 dB LAeq.

## Data still to collect for a PhD jury
AQI/PM2.5 (Tehran Air Quality Control Co.), on-site dB(A) at 3 times of day, official EUI, micro-zonation fault setbacks, Kasmaei page numbers, Ministry of Health area tables from the original PDF.
