# First Principles — Blender Engineering (process guidance)

| Field | Value |
|---|---|
| Date | 2026-07-13 |
| Class | **Process guidance** under Freeze Order — **not** a constitution |
| Future ADR | Candidate if agents repeatedly skip this checklist before Blender-touching code |
| Decision Log | `ED-2026-07-13-003` |
| Related | Learning Constitution · Curriculum Policy v2 · Knowledge Lifecycle · Engineering Autonomy |

## Classification (Freeze Order)

This document **operationalizes** how agents reason before Blender implementation. It does **not** amend Master / Learning Constitution text. Do **not** create `*CONSTITUTION*` files for this protocol.

## Mandatory checklist (before writing Blender-touching code)

1. **Identify** the Blender subsystems involved.
2. **Explain why** each subsystem exists.
3. **Explain how** the subsystems interact.
4. **Identify which API** owns each responsibility.
5. **Identify which VERIFIED lessons** support the reasoning (Academy M01/M02 or INDEX).
6. **Predict** expected runtime behavior.
7. **Predict** possible failure modes.
8. **Define** how success will be validated.

Only after these steps may implementation begin.

## Implementation as experiment

Implementation validates the engineering model. If observed behavior differs from prediction:

1. Record the discrepancy (Decision Log / experiment notes / CONFLICTS if dual hypotheses).
2. Explain why the model was incorrect.
3. Update the engineering model.
4. Update the Knowledge Graph when edges or confidence change.

## Mapping to existing canon

| Protocol step | Existing home |
|---|---|
| Subsystems / API ownership | Academy Module 01–02 · adapter mapping knowledge |
| VERIFIED lesson support | `lesson-states.md` · Understanding Evidence (Curriculum Policy v2) |
| Predict / validate | Lifecycle Implement → Test → Validate |
| Discrepancy → model update | Lifecycle Continuous Monitoring · Phase 6 CONFLICTS / graph |
| Execution before docs | Freeze Order Execution Priority · `ED-2026-07-13-002` |

## Out of scope

- New governance articles or competing constitutions
- Claiming Understanding Evidence by rephrasing this checklist
- Unlocking Module 03 or auto-implementing Phase 7 proposals without an engineering directive
