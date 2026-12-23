---
name: archdaily-project-pen
description: >-
  Reads ArchDaily project pages for published drawing grammar (poche floor
  plans, aligned plan+section sheets, named rooms, courtyard/void as a room)
  and applies that pen to DAEDALUS sheets without copying millimetres or
  claiming a 300-project binge. Use when the user asks to study ArchDaily,
  architects' documentation, قلم, published floor plans/sections, or to
  convert magazine drawings into a skill.
---

# ArchDaily project pen (documentation grammar)

**Role:** How to **read** a published project page and steal **graphic grammar**, not millimetres.  
**Canon:** `knowledge/04-architecture/archdaily-project-documentation-pen.md`  
**Ledger:** `experiments/ba-archdaily-pen-001/` (queue toward 300; never fake n)  
**Sheets after this:** `design-architecture-drawing-set` (سایت + پلان + برش + نما)  
**Honesty:** `n_300_claim=false` · `copy_mm=false` · `prize_claim=false` · `bim_pass=false` · `degree_claim=false`

ArchDaily lists **tens of thousands** of projects. One session cannot review all architects. Encode the **page + drawing grammar**, then add cohort cards. Do not write «۳۰۰ پروژه را خواندم» unless the ledger `n_drawings_read` is actually 300.

## When to use

- User says ArchDaily / مستندات پروژه / قلم معماران / published plans.
- Agent is about to treat hero photos as the architecture.
- Agent is about to trace a magazine plan into Revit.

**Not** for copying prize/house millimetres (CF-PRIZE-01). **Not** a CD / NBS set. **Not** a diploma.

## Eight sections (how this pen sits in BIM Studio)

Same S0–S7 as `design-architecture-drawing-set`. Poche + named rooms + void-as-room + hall feed **S2**. Aligned plan+section feed **S3**. ArchDaily often omits elevation — **S4 still required**. MCP: `daedalus-bim-studio`. Do not copy millimetres into Revit.

## Page grammar (jump the photos)

Published ArchDaily project pages are usually:

1. **Hero photos** — atmosphere. Not the pen.
2. **Specs** — architect, city, year, area, typology. Record these on the cohort card.
3. **Architect text** — marketing / press. Useful for climate/parti *claims*; not a working drawing.
4. **Gallery** — photos first, then **line drawings**. Seek captions: Floor Plan, Ground Floor Plan, Site Plan, Section, Elevation, Axon, Diagram.
5. **Ads / “Browse our brands” / manufacturer tags** — ignore.
6. **Signup overlay** — may dim the drawing. If poche is still readable, stamp **overlay-limited**; do not millimetre-read through blur.

If the gallery has no drawing caption, stamp `drawings_seen=none` and **keep going**. Do not pause the queue to ask about chairs.

## The pen (what to steal)

| Cue | Meaning on the sheet | DAEDALUS act |
|---|---|---|
| **Poché** | Walls filled dark; rooms are light fields | Continuous wall thickness, not four edge-butt cubes |
| **Named rooms** | Labels live *inside* the space | `create_room` names; closets are rooms |
| **Void as room** | Court / double-height drawn, not leftover white | حیاط / نورگیر is program |
| **Furniture as plan** | Beds, tables, seating groups | T1 literacy; Hands furniture still DEFERRED until استاد says |
| **Plan + section aligned** | Same cut idea on one sheet | Mark S2 cut line; draw S3 through the void |
| **Trees as symbols** | Plan circles / section silhouettes | Site literacy, not botanical PASS |
| **Hall drawn** | Circulation is a space | فضای تقسیم + راهرو as named rooms (استاد law) |
| **Numbered legend** | Rooms keyed 1–n beside the sheet | Still create named Revit rooms; legend is magazine grammar |
| **North + scale bar** | Sheet claims to be measured | ISO 5455 on *our* mm; do not scale their JPEG |
| **Existing vs new overlay** | Cyan/grey vs black poche on reuse | Document intervention; do not decorate our villa in cyan |
| **Before / after pair** | Two plans of the same unit | Reuse literacy; hall still a room in both |
| **Multi-plan sheet** | Several 1:100 plans + N on one page | One ISO 1:N per sheet in DAEDALUS; still name every room |

**Do not steal:** door/window millimetres, room areas from the JPEG, climate from a desert court onto نوشهر, manufacturer glass types.

## Procedure (one project)

```
- [ ] 1. Open the project URL. Record architect / year / city / typology
- [ ] 2. Skip hero. Open gallery images whose caption is a drawing type
- [ ] 3. Stamp what was actually seen: photo | caption | poche-readable | millimetre-read
- [ ] 4. Extract ≤5 pen notes (grammar only). copy_mm stays false
- [ ] 5. Append one row to experiments/ba-archdaily-pen-001/COHORT.md
- [ ] 6. Apply grammar to OUR sheets via design-floor-plan / design-building-section
- [ ] 7. Never NewFamilyInstance from their JPEG
```

## Cohort toward 300

Canon method: `experiments/ba-archdaily-pen-001/README.md`.

- Target **300** is a **queue**, stratified (house / apartment / public / landscape / reuse).
- About **20 cards per tick**, not a binge of empty SKILL.md.
- `n_drawings_read` counts only rows with a drawing caption actually opened.
- Listing titles without a drawing stamp **do not count**.
- Offices in “related” chips are **not** an oeuvre review.

When the user asks «۳۰۰ تا را خواندی؟» answer with the ledger numbers, not a vibe.

## Apply to the live villa (when Hands are allowed)

استاد spatial law still wins over magazine courts:

- Bedrooms ≥ 12 m²; every bedroom a master (en-suite + labeled closet).
- Diagram first; **فضای تقسیم** + **راهرو** as rooms; do not punch beds off living.
- Live L at x=130000; do not smash x=80000 or U-court x=170000.
- Furniture DEFERRED. No Gehry AUTO_CONTINUE. No Dubai.

## Anti-patterns

| Bad | Do instead |
|---|---|
| «همه معماران را بررسی کردم» | One catalog size + n from COHORT.md |
| Tracing their plan into Revit | Our parti, our mm |
| Hero photo as نما | Orthographic elevation sheet |
| Roof-from-sky as پلان | ~1.2 m AFF poche |
| ArchDaily omitted elevation → skip نما | DAEDALUS still needs four sheets |
| Treating architect text as code | PR ≠ مبحث |

## Additional resources

- Cohort + honesty flags: [reference.md](reference.md)
- Knowledge: `knowledge/04-architecture/archdaily-project-documentation-pen.md`
- Conflict: `knowledge/CONFLICTS.md` CF-ARCHDAILY-01
