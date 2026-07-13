# Requirements Traceability Matrix

| Requirement | Architecture/Decision | Implementation | Test | Validation |
|---|---|---|---|---|
| EBP-REQ-001 | ADR-0001 | `scripts/validate_bootstrap.py` | `tests/test_bootstrap.py` | `docs/validation/REGISTER.md` |
| EBP-REQ-002 | ADR-0001 | `.git/` | bootstrap validator | `docs/validation/REGISTER.md` |
| EBP-REQ-003 | ADR-0001 | `docs/**/INDEX.md` | bootstrap validator | `docs/validation/REGISTER.md` |

| BLN-FR-001 | ADR-0003; Sprint-1 architecture | Planned: `planner` | Planned unit/negative tests | AT-BLN-002/003/005 |
| BLN-FR-002 | ADR-0003; Sprint-1 architecture | Planned: `planner` | Determinism tests | AT-BLN-001 |
| BLN-IR-001 | ADR-0002 | Planned: `execution`, `blender` | Subprocess/Blender integration | AT-BLN-001/006/007 |
| BLN-FR-003 | ADR-0002/0003 | Planned: `blender` | Blender integration | AT-BLN-001/004 |
| BLN-FR-004 | ADR-0004 | Planned: `blender` observer | Report tests | AT-BLN-001/008 |
| BLN-PR-001 | ADR-0002 | Planned: `execution` | Timeout test | AT-BLN-001/006 |
| BLN-SR-001 | ADR-0002/0003 | Planned: validator/runner | Security negatives | AT-BLN-004/005 |
| BLN-NFR-001 | ADR-0002 | Planned boundaries | Import/contract review | Architecture review |
| BLN-OR-001 | ADR-0004 | Planned report metadata | Report test | AT-BLN-001 |

| ARCH-NFR-001 | ADR-0005; Dependency Rules | Planned architecture tests | Import boundary tests | Architecture review |
| ARCH-IR-001 | ADR-0005 | Planned Tool Adapter port | Fake/Blender contract tests | Sprint-1 acceptance |
| ARCH-NFR-002 | ADR-0006 | `core/contracts/schemas/`; registry and validator | 20 Phase 1 contract tests | VAL-S1-P1-001 |
| ARCH-FR-001 | ADR-0004/0005 | Planned Validator port | Incorrect-observation test | AT-BLN-008 |
| ARCH-NFR-003 | ADR-0005 | Planned Planner port | Pure planner tests | Architecture review |
| ARCH-OR-001 | ADR-0007 | Planned Event Bus port | Event envelope tests | Lifecycle evidence |
| ARCH-NFR-004 | ADR-0006/0009 | `core/versioning/compatibility.py` | Compatibility tests | Contract validation |
| COG-FR-001 | ADR-0015 | `cognition/experience/` | `tests/unit/test_cognition.py` | Schema + integration |
| COG-FR-002 | ADR-0015 | `cognition/reflection/` | Reflection unit tests | Integration loop |
| COG-FR-003 | ADR-0015 | `cognition/metacognition/` | Meta-cognition tests | Integration loop |
| COG-FR-004 | ADR-0015 | `cognition/learning/` | Learning manager tests | Approval gate tests |
| COG-FR-005 | ADR-0015 | `cognition/knowledge/` | Consolidation tests | Promotion rules |
| COG-FR-006 | ADR-0015 | `cognition/confidence/` | Calibration tests | Never-100% test |
| COG-FR-007 | ADR-0015 | `cognition/growth/` | Growth manager tests | Explainable transition |
| COG-FR-008 | ADR-0015 | `cognition/metrics/` | Metrics tests | Versioned snapshot |
| COG-FR-009 | ADR-0015 | `cognition/memory/` | Memory tests | Traceability |
| COG-FR-010 | ADR-0015 | `cognition/proposals/` | Proposal tests | Pending approval only |
| COG-FR-011 | ADR-0015 | `cognition/research/` | Research tests | Unknown → task |
| ARCH-SR-001 | ADR-0003/0006 | Planned payload schema registry | Invalid/unregistered action tests | Security review |
| ARCH-NFR-005 | ADR-0005/0007 | Composition root only | Dependency inventory | Sprint-1 review |
