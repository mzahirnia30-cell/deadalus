---
name: higgsfield-3d-revit
description: Higgsfield (3D Jutsu + Blender plugin + MCP bridge) — what it actually does for modeling, and the REAL path from its GLB output into Revit. Load when the user mentions Higgsfield, AI 3D scene generation for architecture, or asks whether Higgsfield connects to Revit/BIM.
---

# Higgsfield → Revit (honest capability map)

**Sources (researched 2026-09-24):** higgsfield.ai/blog/higgsfield-3d-jutsu (Sep 5, 2026) ·
higgsfield.ai/blog/higgsfield-blender-plugin (Aug 20, 2026) · higgsfield.ai/docs.
Confidence: high on product facts (first-party pages); **no Revit/BIM page exists** — that
absence is itself the finding.

## What Higgsfield IS

- **3D Jutsu** — browser workspace: prompt/reference → editable 3D scene (objects, layout,
  lighting, cameras, animation) assembled by an AI agent on Higgsfield's Supercomputer.
  Scene data is real geometry you can move/rotate/scale, with revision history.
- **Exports:** animated **MP4**, static frame, and **GLB** (with dimensions/size set pre-render).
  Imports: **GLB with animation** (Mixamo characters, curated GLB assets).
- **Blender plugin** — floating bar in the viewport: Scene Builder (blockout as real editable
  geometry), 3D Model (prompt/ref → quad mesh + UVs + PBR), Character Animation (rigged),
  Image 4K, Video, Camera, Asset library. Cloud generation (no local GPU needed for it).
- **MCP Bridge** — `bridge.higgsfield.ai/mcp`: add as MCP server in an agent assistant, sign in,
  then prompt scenes directly ("Build me a calibration bay blockout in Blender").
- Models behind it: Meshy 5 (3D), Seedance (video), Nano Banana/Seedream/GPT Image (image).
- Pricing: Auto model messages free-ish on Jutsu; specific LLMs burn account credits.

## What Higgsfield IS NOT (say this out loud)

- **No Revit integration. No IFC/BIM export. No Autodesk anything.** Nothing in the product,
  docs, or plugins mentions Revit — verified absence, not an oversight in this document.
- Not a BIM tool: no levels/sheets/parameters/rooms; geometry is viz/game-grade (GLB).
- GLB is not directly importable by Revit (Revit: FBX/OBJ/IFC/USD glTF via add-ins).

## The real pipeline Higgsfield → Revit

Choose by what the geometry is FOR:

1. **Massing / context / viz reference** (most common):
   `Higgsfield 3D Jutsu → GLB → Blender (plugin or manual import) → clean scale/orientation
   → FBX or IFC (with a Blender IFC addon) → Revit link/import`
   Treat as underlay: trace massing walls/floors in Revit; never trust AI topology as BIM.
2. **Through this repo's own stack** (deterministic, BIM-native):
   keep the design in DAEDALUS's JSON concept → `daedalus-bim-studio` codegen
   (`mcp_daedalus` / revit-plugin CodeRunner) emits real Revit elements via Revit API C#.
   Higgsfield then only for marketing renders of the result — not as the source of record.
3. **Agent-driven blockout** (fast iteration):
   register the MCP bridge → agent requests blockout in Blender → export GLB/FBX → pipeline 1.

## Rules

- **Never claim Higgsfield exports IFC or writes to Revit.** If asked "وصله به رویت؟" answer:
  مستقیم نه — خروجی GLB است؛ مسیر از طریق Blender/IFC یا codegen ددلalus.
- Scale check on every import: Jutsu scenes are meter-ish but unverified per scene — verify
  against a known dimension before trusting.
- Topology from AI generators needs decimation/cleanup before FBX or it bloats Revit imports.
- MCP bridge requires a signed-in Higgsfield account + internet; the plugin is not offline.
