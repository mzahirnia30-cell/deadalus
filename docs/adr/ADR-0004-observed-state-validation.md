# ADR-0004 — Observed-State Validation

- **Status:** Proposed
- **Review date:** Before TASK-008

## Problem Statement
A successful Blender exit code does not prove the requested scene state exists.

## Context
Sprint 1 must validate perception → planning → execution → validation, not merely launch a tool.

## Requirements
BLN-FR-004, BLN-OR-001.

## Alternatives
1. Trust exit code.
2. Inspect generated `.blend` externally.
3. Observe scene state inside Blender and emit JSON.

## Trade-offs
In-Blender observation uses the same runtime but directly accesses authoritative scene data. External `.blend` parsing would add unsupported complexity. Exit code alone is inadequate.

## Chosen Solution
After execution, a distinct observer reads Blender scene state and writes a versioned report with explicit checks and tolerances. Tests assert both report content and process status.

## Technical Consequences
The observer is separate code with independent tests but shares the Blender adapter runtime.

## Research Consequences
Validate which `bpy` properties provide evaluated dimensions and version metadata for the pinned release.

## Future Migration Strategy
Add independent artifact inspection only if evidence shows in-runtime observation is insufficient.

## Related Documents
EPIC-001, SRS-SPRINT-001, Sprint-1 architecture.

## Dependencies
Blender Python API (`bpy.data`, object properties, `bpy.app`).
