---
name: design-architecture-drawing-set
description: >-
  Routes DAEDALUS architecture work as an eight-section drawing set (brief,
  site plan, floor plan, section, elevation/facade, assemblies, eye QA, BIM
  Hands). Use when the user asks for architecture skills, طراحی پلان, طراحی نما,
  سایت پلان, برش, a full drawing set, or "all architecture skills". Does not
  binge stubs, claim a diploma, or skip PNG Self-Read.
---

# Design — Architecture drawing set (skill catalog)

**Role:** Capability routing for **architectural sheets**, not a new constitution.  
**Canon:** `knowledge/04-architecture/architecture-drawing-set-skills.md`  
**Architect-scale MAP (~250k named, not mastered):** `.cursor/skills/design-architecture-skill-taxonomy/SKILL.md`  
**Published-page grammar (ArchDaily poche, not 300-fake):** `.cursor/skills/archdaily-project-pen/SKILL.md`  
**Machine catalog (sheets):** `experiments/ba-architecture-drawing-set-001/catalog.json`  
**Checker:** `python experiments/ba-architecture-drawing-set-001/check_drawing_set.py`  
**Also load:** `.cursor/skills/design-orchestration/SKILL.md` when two or more agents write.

**Honesty:** Not a B.Arch. Not نظام مهندسی. Not RIBA appointment. Not BIM PASS.  
`degree_claim=false` · `bim_pass=false` · `professional_delivery_today=false`

## When to use

- User wants the **best architecture skills** split into sections.
- A villa / house must include **سایت پلان + پلان + برش + نما** (classic set).
- Agent is about to model walls and call it architecture.

**Not** for Street Eye 1000-stub binge, Dubai, Gehry AUTO_CONTINUE, or mid/high-rise.

## Eight sections (load in order)

| ID | Section | FA | Seeded skill (load this) | Do not confuse with |
|---|---|---|---|---|
| **S0** | Brief / parti | برنامه و پارتی | `deadalus-architect-agent` + prize-plan knowledge | Empty moodboard |
| **S1** | Site plan | سایت پلان | `design-site-plan` | Rendered lawn leftover |
| **S2** | Floor plan | طراحی پلان | `design-floor-plan` then `design-villa-to-lowrise-plans` | Named rooms in a rectangle |
| **S3** | Section | برش | `design-building-section` | Camera-from-sky "top" |
| **S4** | Elevation / facade | طراحی نما | `design-facade-elevation` then Street Eye critique | Perspective hero as the sheet |
| **S5** | Assemblies | بازشو / پله / جزئیات | doors-windows, stairs, building-elements-details | Painted holes |
| **S6** | Eye / QA | چشم | `design-architect-visual-qa` | Inventory counts |
| **S7** | BIM Hands | دست | `deadalus-architecture-agent-app` | Blender as Revit |

Required sheets for any "full architecture" claim: **S1 + S2 + S3 + S4**. Missing one = FAIL_CLOSED.

**BIM Studio MCP (2026-08-27):** those eight sections sit in `daedalus-bim-studio` as tools `family_wants_lacks` (S0), `analyze_site` (S1), `design_from_brief` (S2), `elevation_rhythm` (S4), `hands_status` (S7). Plugin ribbon **Studio Map** is Hands, not a diploma. Skill: `daedalus-bim-studio`.

## RIBA 2020 map (guidance only)

| RIBA stage | DAEDALUS section | Honest status |
|---|---|---|
| 0–1 Strategic / Brief | S0 | Educational brief only |
| 2 Concept (plans, sections, elevations, site) | S1–S4 | **This catalog's home** |
| 3 Spatial coordination | S2+S5 + Hands | Partial (Revit live, lock-aware) |
| 4 Technical design | S5 details at 1:20 | **Not claimed complete** |
| 5–7 Construction / use | — | Out of scope |

Sources: RIBA Plan of Work 2020 Overview (riba.org PDF, fetched 2026-08-19). Not a UK contract.

## Agent procedure

```
- [ ] 1. Read this skill + catalog.json (do not invent a 9th binge section)
- [ ] 2. S0: named program + parti (anti-box). Cube grid FAIL_CLOSED
- [ ] 3. S1: site before footprint freeze
- [ ] 4. S2: plan as horizontal section ~1.2 m AFF; furniture is plan (T1)
- [ ] 5. S3: one true cut; mark cut line on plan
- [ ] 6. S4: orthographic elevation; then facade critique
- [ ] 7. S5: assemblies only after openings exist
- [ ] 8. S6: Read PNGs / view exports — no inventory PASS
- [ ] 9. S7: Revit Hands if BIM brief; if chunk_lock HELD and you are not holder → NO-OP
```

## Anti-binge

- Do **not** create 50 empty SKILL.md files because the user said «همه چی».
- «همه چی» = the **required sheet set** + assemblies + eye, not a university.
- Prefer existing Phase 1–2 and Street Eye skills; this catalog **routes**, it does not clone them.
- One experiment / one live write at a time.

## Parallel roles (with orchestration)

| Role | Owns | Skills |
|---|---|---|
| Site | Lot, north, access, setbacks | `design-site-plan` |
| Plan | Rooms, circulation, openings in plan | `design-floor-plan` |
| Section | Cut, heights, stair in cut | `design-building-section` |
| Elevation | Faces, rhythm, ground line | `design-facade-elevation` |
| Integrator | Sheet index + Eye | this skill + visual-qa |

One writer per sheet type. Integrator last.

## Stop criteria

- Required four sheets listed with scale + skill.  
- Honesty flags false until استاد Self-Read.  
- No diploma / Pritzker / Autodesk partnership language.
---
