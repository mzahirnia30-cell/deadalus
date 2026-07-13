# DAEDALUS Platform Architecture

- **Document ID:** ARCH-PLATFORM-001
- **Version:** 0.1.0
- **Status:** Under Review
- **Scope:** Minimum Sprint-1 platform kernel and extension boundaries
- **Owner:** Principal Software Architect
- **Review date:** Before Sprint-1 implementation

## Problem and requirements

DAEDALUS needs one validated Blender vertical slice without binding core orchestration to Blender, an AI model, or an external event product. This architecture addresses ARCH-NFR-001–007 and Sprint-1 BLN requirements.

## Principles

1. Core owns domain envelopes and orchestration policy, never vendor APIs.
2. Ports express required behavior; adapters translate tool/model protocols.
3. Plans are data, not executable source code.
4. Validation uses observations, not executor claims.
5. Side effects are capability-allowlisted, authorized, time-bounded, and correlated.
6. Contracts are versioned independently from implementations.
7. Only Sprint-1 components are instantiated; future ports remain deferred.

## High-level architecture

```mermaid
flowchart LR
    U[Request/API boundary] --> O[Orchestrator]
    O --> P[Planner Port]
    P --> TG[Task Graph]
    TG --> X[Execution Engine]
    X --> TA[Tool Adapter Port]
    TA --> B[Blender Adapter]
    X --> OB[Observation Engine]
    OB --> TA
    OB --> V[Validation Engine]
    V --> O
    O -. optional after validation .-> M[Memory Port]
    O -. optional retrieval .-> K[Knowledge Port]
    P -. optional inference .-> MA[Model Adapter Port]
    O --> EB[Event Bus Port]
    P --> EB
    X --> EB
    OB --> EB
    V --> EB
```

## Major subsystem responsibilities

| Subsystem | Responsibility | Sprint-1 state |
|---|---|---|
| Orchestrator | Correlate one run and enforce lifecycle transitions | Required, minimal |
| Planner | Transform Goal into deterministic Plan | Required; Blender cube only |
| Task Graph | Validate task IDs, dependencies, and acyclicity | Required, single linear graph |
| Execution Engine | Dispatch authorized Actions, timeout, cancellation, results | Required |
| Observation Engine | Request post-action state through adapter | Required |
| Validation Engine | Compare observations with explicit criteria | Required |
| Tool Adapter Interface | Capability discovery, validation, execution, observation | Required |
| Event Bus | Publish typed lifecycle events to in-process subscribers | Required for observability; no broker |
| Memory Engine | Persist validated records through a port | Deferred; no Sprint-1 persistence |
| Knowledge Engine | Retrieve evidence/provenance through a port | Deferred |
| Model Adapter Interface | Optional structured inference boundary | Deferred; planner is deterministic |

## Lifecycle

`RECEIVED → PLANNED → EXECUTING → OBSERVED → VALIDATED | FAILED | CANCELLED`

Transitions are monotonic. Every envelope carries `run_id`, `correlation_id`, contract version, timestamp, and provenance. A failed stage cannot be reported as successful by a later stage.

## Minimal deployment

Sprint 1 is one Python process plus one Blender subprocess. The event bus is synchronous/in-process. JSON files cross the Blender process boundary. No network service, database, message broker, model runtime, or plugin loader is approved.

## Assumptions and constraints

- Local process creation is permitted.
- One run is processed at a time in Sprint 1.
- Blender 4.5 LTS availability remains unverified.
- Security identity, multi-user authorization, durable recovery, distributed ordering, and real-time control requirements do not exist yet.

## Trade-offs

A small hexagonal kernel adds interface discipline now but avoids speculative infrastructure. Generic envelopes use typed `kind` plus schema-validated payloads; this preserves tool neutrality but cannot guarantee semantic compatibility across unrelated tools.

## Five-year objective

The architecture aims to preserve domain envelopes, ports, and adapter isolation for five years. This is not a guarantee: robotics timing/safety, multi-tenant security, distributed transactions, or new regulatory constraints may require architectural change.
