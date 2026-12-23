# revit-design-mcp

A **zero-dependency** MCP server (stdio JSON-RPC, Node ≥18) that turns a
natural-language architectural brief — English or Persian — into a scored
design concept and a precise, millimetre-exact command plan for Autodesk
Revit, executable through a Revit bridge.

This is the design brain used by [DAEDALUS Studio](../apps/daedalus-studio).

## Tools

| Tool | What it does |
|---|---|
| `design_from_prompt` | Parse a bilingual brief → generate a seeded design (massing variant, facade style, per-floor rooms with real x/y/w/h, scored critique) |
| `preview_design` | Same design plus per-floor SVG plan previews |
| `execute_in_revit` | Convert the design into a chunked Revit command plan (grids, levels, slabs, walls, partitions, doors, windows) and run it against the live bridge — **reports failure honestly** if a step is rejected |

## Design engine

- **Seeded PRNG** — the same prompt + seed always yields the same design; change the seed for a new variant.
- **6 massing variants** (bar / L / U / courtyard / tower / terraced), program stacking (day zones low, night zones high), envelope swept toward a near-square plate.
- **Scored critique** — compactness, daylight, circulation, program-fit; each variant gets an overall score and a one-line Persian verdict.
- **Rooms are real rectangles** packed per floor — the plan generator turns their edges into walls, doors (nearest corridor edge), and windows (shell edges, density driven by facade openness).

## Modules

```
src/parse.js    Bilingual brief parser: building types, room counts (۳ اتاق خواب, 8 classrooms),
                areas (250 متر مربع, 1200 sqm), site-vs-gross disambiguation, storeys, style words
src/design.js   Creative engine: program, massing, packing, facades, scoring
src/plan.js     Deterministic Revit command planner, chunked ≤5 items per call (bridge-safe)
src/index.js    Stdio MCP server wiring
```

## Test

```bash
npm test                     # parser regression suite + schema rig
node test/exec-honest-fail.test.js   # failed steps never report success
```

The schema rig validates every generated command against the real Revit
bridge contract (the same 26-tool server in `../mcp-servers-for-revit`).
