# Cognitive Foundation Architecture (Phase 3)

Independent kernels under `cognition/` communicate only through versioned contract
envelopes defined in `core/contracts/schemas/` (additive; Phase 1/2 frozen).

## Data flow

```mermaid
sequenceDiagram
    participant P as Pipeline (composition root)
    participant E as Experience Kernel
    participant R as Reflection Kernel
    participant M as Meta-Cognition Kernel
    participant L as Learning Kernel
    participant C as Confidence Kernel
    participant G as Growth Kernel
    participant X as Metrics Kernel

    P->>E: ExecutionSnapshot → experience-record
    E->>R: experience-record → reflection-report
    R->>L: reflection-report → knowledge-proposal (pending)
    E->>M: experiences + reflections → meta-cognition-report
    M->>Research: unknown_items → research-task
    E->>C: outcome → confidence-calibration
    C->>G: signals → growth-state
    E->>X: aggregates → engineering-metrics
```

## Kernel inventory

| Kernel | Module | Contract |
|---|---|---|
| Experience | `cognition/experience/` | `experience-record` |
| Reflection | `cognition/reflection/` | `reflection-report` |
| Meta-Cognition | `cognition/metacognition/` | `meta-cognition-report` |
| Learning | `cognition/learning/` | `knowledge-proposal` |
| Knowledge | `cognition/knowledge/` | (internal consolidation) |
| Confidence | `cognition/confidence/` | `confidence-calibration` |
| Growth | `cognition/growth/` | `growth-state` |
| Metrics | `cognition/metrics/` | `engineering-metrics` |
| Memory | `cognition/memory/` | (internal traceable store) |
| Proposals | `cognition/proposals/` | `improvement-proposal` |
| Research | `cognition/research/` | `research-task` |

## Replacement strategy

Each kernel exposes a single primary class, accepts/returns contract-shaped dicts,
and stores state in-memory. A future implementation may swap persistence (SQLite,
object store) behind the same envelope interface without changing callers.

Expected lifetime: 2–5 years per kernel before storage-backed replacement.
