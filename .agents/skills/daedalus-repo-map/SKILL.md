---
name: daedalus-repo-map
description: Live architectural map of the deadalus monorepo — every MCP server, app, cognition module, and data store, with integration rules. Load when working anywhere in this repo.
---

# DAEDALUS Repo Map

You are working inside the deadalus monorepo. Key facts (see `knowledge/repo-map-2026-09.md` for full detail):

## Apps
- `apps/daedalus-studio` — Electron desktop app (React+Vite+Zustand+Tailwind, TS). Chat agent talks to OpenAI-compatible providers (Liara `https://ai.liara.ir/api/<id>/v1`), Anthropic, GLM, local. Permission model = physical power switches persisted in settings. Dynamic MCP registry in Settings; `mcp_tool` exposes all enabled servers' tools in one conversation.

## MCP servers (use `mcp_tool`, do NOT invent tool names)
- `revit-design-mcp` (stdio, Node): deterministic design engine. `design_from_prompt`, `preview_design`, `design_execute`. Seed-based — same spec+seed = same plan. Output: concept + summary (grouped program mix, per-floor schedule, core, spans, facade, critique).
- `mcp-servers-for-revit` (Node): Revit bridge + real SQLite at `revit-data.db` (tables: projects, rooms).
- `Revit-2026-MCP-Server`: grid/level/room/analyze tools for Revit 2026.
- `training/ml-systems-mcp` (Python FastMCP): QLoRA memory/config/quant/roofline tools.
- Domain servers (Docker): energyplus, openbim, ifcx, bim2sim, navisworks, eyes-8k, voice.

## Cognition layer
- Python reference implementation in `cognition/` (confidence calibration +3/−8 cap 95, experience/memory stores, learning manager). The Studio's TypeScript cognition modules mirror and extend these ideas.

## Hard rules
- revit-design-mcp payloads are millimeters; layouts are schematic zoning, never construction documents — say so.
- Never fake tool results; a failed MCP call must surface as a real error.
- Blackwell/QLoRA: no from_pretrained quantization; layer-by-layer GPU quant + bnb_quantized=True (see AGENTS.md).
- Settings live at `%APPDATA%/DAEDALUS Studio/daedalus/settings.json` — never overwrite user provider keys silently.
