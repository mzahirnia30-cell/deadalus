# ADR-0003 — Declarative Scene Plan

- **Status:** Proposed
- **Review date:** Before TASK-002

## Problem Statement
Planner output must be executable without accepting arbitrary Python.

## Context
Direct script generation couples planning to Blender and creates an unrestricted code-execution path.

## Requirements
BLN-FR-001, BLN-FR-002, BLN-SR-001, BLN-NFR-001.

## Alternatives
1. Generate Python source.
2. Versioned declarative JSON operation plan.
3. Direct in-process `bpy` calls.

## Trade-offs
JSON limits expressiveness but is inspectable, deterministic, and allowlistable. Python is flexible but unsafe and difficult to validate. Direct calls collapse planning and execution.

## Chosen Solution
Use a strict versioned JSON plan with only reset-scene, create-cube, set-transform, save, and validate operations. Reject unknown operations and fields.

## Technical Consequences
Schema evolution requires explicit versions. Sprint 1 cannot express general Blender behavior by design.

## Research Consequences
No general scene DSL research is authorized in Sprint 1.

## Future Migration Strategy
Add operations only through requirements, schema versioning, compatibility tests, and ADR review.

## Related Documents
EPIC-001, SRS-SPRINT-001, Sprint-1 architecture.

## Dependencies
JSON Schema semantics may be implemented directly or with a library only after dependency review.
