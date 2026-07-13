# Platform Architecture Requirements

- **Document ID:** SRS-ARCH-001
- **Version:** 0.1.0
- **Status:** Under Review
- **Owner:** Principal Software Architect

| ID | Category | Requirement | Priority | Verification | Acceptance |
|---|---|---|---|---|---|
| ARCH-NFR-001 | Non-Functional | Core modules shall not import or expose vendor-specific tool or model APIs. | Must | Architecture/import test | Forbidden dependency set has zero violations. |
| ARCH-IR-001 | Integration | External tools shall integrate through a versioned Tool Adapter contract with declared capabilities and payload schemas. | Must | Contract test | Blender adapter can be substituted by a fake adapter without core changes. |
| ARCH-NFR-002 | Non-Functional | Goal, Task, Plan, Action, Observation, Execution Result, and Validation Report shall use versioned implementation-neutral schemas. | Must | Schema tests | Valid fixtures pass; unknown fields and unsupported major versions fail. |
| ARCH-FR-001 | Functional | Validation shall evaluate tool-derived Observations rather than relying only on Execution Result status. | Must | Acceptance test | Successful execution with incorrect observation produces failed validation. |
| ARCH-NFR-003 | Non-Functional | Planner behavior shall be side-effect-free and independent of Tool Adapter implementations. | Must | Unit/import tests | Planner tests run with no tool installed. |
| ARCH-OR-001 | Operational | Lifecycle events shall carry immutable correlation, type, source, time, and versioned payload data. | Should | Event contract tests | Required envelope fields exist and subscribers cannot mutate authoritative state. |
| ARCH-NFR-004 | Non-Functional | Contract incompatibility shall be explicit; unsupported major versions shall be rejected. | Must | Compatibility tests | Major mismatch returns `UNSUPPORTED_VERSION`. |
| ARCH-SR-001 | Security | Action payloads shall be validated against registered schemas before execution and shall not contain arbitrary executable source unless explicitly approved. | Must | Negative tests | Unregistered/invalid action never reaches adapter execution. |
| ARCH-NFR-005 | Non-Functional | Deferred ports shall not require runtime infrastructure until approved requirements exist. | Must | Dependency review | Sprint 1 has no broker, DB, model SDK, or plugin loader dependency. |

## Traceability

Related: ADR-0002–0007, ARCH-PLATFORM-001, SRS-SPRINT-001, RISK-011–016.
