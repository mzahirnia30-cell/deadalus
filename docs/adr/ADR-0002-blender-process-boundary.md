# ADR-0002 — Blender Process Boundary

- **Status:** Proposed
- **Review date:** Before TASK-006

## Problem Statement
DAEDALUS must control Blender without embedding Blender as the platform runtime.

## Context
Official Blender documentation supports background execution and Python scripts. Blender Python has unrestricted host access, so execution must be bounded.

## Requirements
BLN-IR-001, BLN-FR-003, BLN-SR-001, BLN-NFR-001, BLN-OR-001.

## Alternatives
1. Blender subprocess with JSON files.
2. Blender as a Python module.
3. GUI automation.
4. In-process third-party `bpy` package.

## Trade-offs
A subprocess is observable and isolated but incurs startup cost. Blender-as-module requires a special build. GUI automation is brittle. An independently packaged `bpy` adds provenance/version risk and is unnecessary.

## Chosen Solution
Invoke a configured Blender 4.5 LTS executable with `--background --factory-startup --disable-autoexec --python <trusted-adapter-script> -- <paths>`. Pass only controlled file paths and JSON data; enforce timeout and capture outputs.

## Technical Consequences
Blender becomes an external runtime dependency. Startup overhead is accepted. Adapter tests require Blender; planner tests do not.

## Research Consequences
Confirm exact argument behavior and Blender availability in the target environment.

## Future Migration Strategy
Keep the runner contract stable; replace subprocess transport only through a new ADR and compatibility tests.

## Related Documents
SRS-SPRINT-001, Sprint-1 architecture, EDRS research report.

## Dependencies
Blender 4.5 LTS executable; Python standard library.
