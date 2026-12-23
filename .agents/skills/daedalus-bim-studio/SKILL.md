---
name: daedalus-bim-studio
description: >-
  DAEDALUS BIM Studio: curated MCP (12 primary tools) plus Revit named-pipe
  Hands. Family wants/lacks, professor rubric, MIT public OCW map, eight
  drawing-set sections. Not a diploma, not Pritzker, not a cube, not an ism.
  Use when the user asks for deadalus bim studio, the Revit design plugin,
  MIT-scale studio plan, or rebuilding this MCP.
---

# DAEDALUS BIM Studio (brain + Hands)

**Canon:** `knowledge/04-architecture/bim-studio-professor-plugin-map.md`  
**Code:** `daedalus-bim-studio/mcp_daedalus/core.py`  
**Plugin:** `daedalus-bim-studio/revit-plugin/Application.cs` (pipe `\\.\pipe\DaedalusBIM`)  
**Also:** live add-in `127.0.0.1:8083` via `deadalus-architecture-agent-app`

**Honesty:** `degree_claim=false` · `prize_claim=false` · `bim_pass=false` · `enrollment=false`  
Not Autodesk. Not AGI. Plugin does **not** design alone.

## Loop

```
studio_stamps → family_wants_lacks → professor_critique
  → drawing_set_gate + anti_box_gate
  → analyze_site → design_from_brief / solve_plan
  → elevation_rhythm (no Ando/Hadid cosplay)
  → hands_status; if down → NEEDS_USER
  → Eye PNG; human Self-Read before any PASS
```

Primary tools (12): `studio_stamps`, `family_wants_lacks`, `professor_critique`, `curriculum_map`, `drawing_set_gate`, `anti_box_gate`, `analyze_site`, `design_from_brief`, `solve_plan`, `massing_parti`, `elevation_rhythm`, `hands_status`.

## Eight sections in the plugin

| ID | Sheet | MCP | Hands |
|---|---|---|---|
| S0 | Brief / household | family + professor | Studio Map dialog |
| S1 | Site | analyze_site | pipe / :8083 |
| S2 | Plan | design_from_brief | walls/rooms |
| S3 | Section | claimed S3 | true cut |
| S4 | Elevation | elevation_rhythm | openings |
| S5 | Assemblies | curriculum next | types that exist |
| S6 | Eye | stamps stay false | view export |
| S7 | Hands | hands_status | this add-in |

Required sheets: **S1+S2+S3+S4**. Cube or «نمای رومی / مدرن / مینیمال / بروتالیسم» = FAIL_CLOSED.

Caspian default outdoor = **loggia**, not a desert courtyard.

MIT OCW is a **public literacy map** (`curriculum_map`), not enrollment.
