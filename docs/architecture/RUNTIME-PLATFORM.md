# Runtime Platform Architecture (Phase 4)

Tool-agnostic execution under `runtime/`; Blender lives only under
`integrations/blender/` (ADR-0016).

## Data flow

```mermaid
sequenceDiagram
    participant P as Planner
    participant R as RuntimeEngine
    participant A as BlenderAdapter
    participant O as ObservationLayer
    participant V as RuntimeValidator
    participant E as ExperienceKernel

    P->>R: validated Plan
    R->>A: Action envelopes
    A->>A: SceneTranslator → scene ops
    A-->>R: ActionOutcome + SceneState
    R->>O: SceneState → observation
    R->>V: trace + scene → validation-report
    V-->>E: ExecutionSnapshot (composition root)
```

## Milestone inventory

| Milestone | Module | Notes |
|---|---|---|
| Runtime Core | `runtime/engine.py` | Topological plan execution via adapters |
| Blender Adapter | `integrations/blender/adapter.py` | `in_memory` default; `subprocess` opt-in |
| Scene Translator | `integrations/blender/translator.py` | Declarative ops allow-list (ADR-0003) |
| Observation | `runtime/observation.py` | Contract-valid `observation` envelopes |
| Validation | `runtime/validation.py` | Adds `object_exists` (EQ-18) |
| Metrics | `runtime/metrics.py` | Versioned runtime counters |
| Tests | `tests/unit/test_runtime*.py`, integration | No Blender required |
| Documentation | this file + ADR-0016 | |

## Replacement strategy

Swap `BlenderAdapter` for another tool adapter without changing `RuntimeEngine`.
Replace in-memory scene with subprocess Blender when `DAEDALUS_BLENDER` is set.
