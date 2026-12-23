# Skill: Revit Prompt Design (پرامپت → طراحی → رویت)

**Status:** Live · deterministic, no AI provider required · executes in Revit 2026 through the proven bridge.

## What this skill does
Turns a plain-language architectural brief (Persian **or** English) into:
1. A parsed spec (type, rooms+counts, areas, storeys, style).
2. A **scored creative concept** — massing variant (bar / L / U / courtyard / tower / terraced), per-floor room layout, facade style, structural grid.
3. A **chunked Revit command plan** (≤5 items per call) executable through `mcp-servers-for-revit` (WebSocket 8083, plugin inside Revit 2026).

## Components
| File | Role |
|---|---|
| `revit-design-mcp/src/parse.js` | Bilingual regex parser — 10/10 regression suite (`test/parse.test.js`) |
| `revit-design-mcp/src/design.js` | Architect engine: seeded PRNG, program stacking (day low / night high), envelope sweep, shelf-packing, facade styles, scored critique, SVG |
| `revit-design-mcp/src/plan.js` | Command planner: grid (flat schema), levels, slabs, shell walls, deduped interior partitions, named rooms, stats step |
| `revit-design-mcp/src/index.js` | Zero-dep stdio MCP server: `design_from_prompt`, `preview_design`, `execute_in_revit` |

## MCP bindings (registered in apps/daedalus-studio/src/main/mcp.ts)
- **`revit-design-mcp`** — `node revit-design-mcp/src/index.js`
  - `design_from_prompt {prompt, seed?, variant?}` → parsed + concept + plan + `executableSteps`
  - `preview_design {…}` → same + per-level SVG
  - `execute_in_revit {…}` → spawns the bridge server and drives Revit directly (honest per-step errors)
- **`revit-mcp`** — the 26-tool Revit bridge; execution path proven live (grids + 20 levels created in Revit during the Tenjin phase)

## Communication facts (learned from mcp-servers-for-revit)
- Node MCP server ↔ WebSocket **port 8083** ↔ plugin inside Revit 2026; a document must be open; auto-start patched into the plugin.
- Units: **millimeters** everywhere. Batch payloads use `data` arrays. `typeId` omitted → project-default types.
- `create_grid` uses a **flat schema** (xCount/xSpacing/xExtentMin/Max, yCount/…, elevation) — NOT a data array.
- Batches >5 items risk the bridge's 2-minute per-command timeout → always chunk ≤5.

## Creativity model
- `seed` drives a mulberry32 PRNG → variant + facade choice; same seed = same design (reproducible).
- Critique scores: compactness 30%, daylight 25%, circulation 25%, program fit 20% → overall 0–100 with one-line verdicts (FA + EN).
- «طرح دیگر» = seed+1: a different, equally-buildable concept.

## Honest boundaries
- Layouts are schematic zoning for concept design — not construction documents.
- Room partitions are real wall segments on room edges (deduped, slivers <800 mm skipped), but doors/windows/furniture are later phases.
- Execution stops at the first Revit rejection and reports it verbatim — nothing simulated.
