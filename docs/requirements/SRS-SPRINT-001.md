# Sprint 1 System Requirements

- **Document ID:** SRS-SPRINT-001
- **Version:** 0.1.0
- **Status:** Under Review
- **Owner:** Unassigned
- **Review date:** Before implementation

| ID | Category | Requirement | Rationale | Priority | Dependencies | Verification | Acceptance | Related ADR/Risk/Component |
|---|---|---|---|---|---|---|---|---|
| BLN-FR-001 | Functional | The system shall validate a versioned bounded cube request before starting Blender. | Prevent unsupported execution. | Must | None | Unit test | US-BLN-001 criteria pass. | ADR-0003; RISK-005; planner |
| BLN-FR-002 | Functional | The system shall deterministically map a valid request to a canonical scene plan without side effects. | Separate planning from execution. | Must | BLN-FR-001 | Unit/property tests | Repeated equivalent input yields equivalent canonical output. | ADR-0003; planner |
| BLN-IR-001 | Integration | The system shall invoke a configured Blender 4.5 LTS executable as a subprocess in background, factory-startup mode with auto-execution disabled. | Establish a bounded replaceable boundary. | Must | BLN-FR-002 | Integration test/process inspection | Expected flags, timeout, output capture, and exit propagation verified. | ADR-0002; RISK-006; blender |
| BLN-FR-003 | Functional | The Blender-side executor shall create exactly one cube from the approved plan and save the result to an allocated output path. | Produce observable state. | Must | BLN-IR-001 | Blender integration test | Output scene contains the specified single mesh object. | ADR-0002; blender |
| BLN-FR-004 | Functional | The validator shall inspect resulting Blender scene state and emit a versioned JSON report. | Avoid treating process completion as success. | Must | BLN-FR-003 | Acceptance test | Report fields and checks satisfy US-BLN-004. | ADR-0004; validation |
| BLN-PR-001 | Performance | The reference acceptance run shall complete within 60 seconds on the validation environment, excluding first-time installation. | Bound hangs and feedback time. | Should | BLN-IR-001 | Timed integration test | Process completes or is terminated at 60 seconds. | RISK-007; execution |
| BLN-SR-001 | Security | The system shall reject arbitrary script content and shall launch Blender with embedded-script auto-execution disabled. | Blender Python is unrestricted. | Must | BLN-FR-001 | Negative/security test | Script fields rejected; `--disable-autoexec` present. | ADR-0002; RISK-005 |
| BLN-NFR-001 | Non-Functional | Blender-specific code shall remain behind a versioned adapter contract and outside core planning logic. | Preserve replaceability. | Must | ADR-0002 | Architecture/test review | Planner tests run without Blender; imports respect boundaries. | ADR-0002; blender/integrations |
| BLN-OR-001 | Operational | The exact Blender version and invocation evidence shall be captured in the validation report. | Reproducibility and diagnosis. | Must | BLN-IR-001 | Report inspection | `bpy.app.version_string` and command metadata are present. | RISK-006; validation |

## Assumptions

- Blender 4.5 LTS is obtainable for the target validation environment.
- The reference cube uses Blender units with no unit conversion.
- A local subprocess boundary is permitted.

## Unknowns

- Target operating system and Blender installation mechanism.
- Whether the CI runner can legally and technically install Blender.
- Exact supported 4.5 LTS patch version at implementation time.

## Constraints

No model inference, network access, arbitrary scripts, rendering, UI automation, or untrusted `.blend` input.
