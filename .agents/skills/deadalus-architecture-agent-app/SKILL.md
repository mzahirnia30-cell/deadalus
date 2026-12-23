---
name: deadalus-architecture-agent-app
description: >-
  Local DAEDALUS Architecture Agent app: prompt-in closed loop (BM25 retrieve,
  constrain, Revit Hands act, verify, journal) until PLAN_SCHEMA / REVIT_VIEW,
  FAIL_CLOSED, or NEEDS_USER. Use when the user wants the architecture-agent app,
  DeepSeek-Harness-class studio, professor cite-then-act, or apps/architecture-agent.
---

# Deadalus Architecture Agent App

**Entry:** `python apps/architecture-agent/server.py` → http://127.0.0.1:8765/  
**CLI:** `python apps/architecture-agent/engine.py --brief "..." --act-mode bim --max-iters 12`  
**Canon:** `knowledge/01-system-design/architecture-agent-closed-loop-runtime.md`  
**Family discipline:** `knowledge/13-building-design/revit-family-creation-discipline.md`

## Hard stamps

- Human-made system. Not AGI. Not unbounded.
- Hands = **Revit** (`127.0.0.1:8083`). Not Blender. Not Street Eye primary.
- PASS = **PLAN_SCHEMA** or **REVIT_VIEW**. Never photoreal / villa-done / 100% Revit / Autodesk partnership.
- CF-01 still open — no invented مبحث millimetres.
- If Revit plugin is down → BIM briefs **NEEDS_USER** (open Revit + add-in).
- Windows-MCP refused. `send_code_to_revit` dry-run unless confirm (plugin FailurePreprocessor).
- No cube WC/LAV/windows. Level-based place `XYZ(x,y,0)` offset 0.
- Do not auto-implement EP-019.
- No Dubai / DCS-001 / BA-M06 / BA-M07 / Kouhak work.

## Loop (do not skip)

PERCEIVE → RETRIEVE (BM25, Revit/IR/Neufert) → PROFESSOR cite → ACT (plan repair + Revit Hands) → VERIFY (view export, not inventory) → WRITE journal → repeat.

Stop: PASS | FAIL_CLOSED after N | NEEDS_USER.

## After any building claim

Load `design-architect-visual-qa`. Geometry claims need a Revit view export, not element counts.
