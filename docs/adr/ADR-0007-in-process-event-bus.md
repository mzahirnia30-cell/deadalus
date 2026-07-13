# ADR-0007 — In-Process Lifecycle Event Bus

- **Status:** Proposed
- **Review date:** Before orchestrator implementation

## Problem Statement
Components require observable lifecycle events without introducing distributed infrastructure or direct subscriber coupling.

## Context and Requirements
ARCH-OR-001 requires correlated lifecycle evidence; no delivery, replay, scale, or distributed requirements exist.

## Alternatives
1. Direct callbacks between all components.
2. External message broker.
3. In-process Event Bus port with CloudEvents-compatible external envelope.

## Trade-offs
Callbacks create coupling. A broker introduces operational complexity and delivery semantics not required by Sprint 1. An in-process bus is simple but not durable and provides at-most-once delivery.

## Chosen Solution
Define an Event Bus port and immutable lifecycle envelope. Sprint 1 uses synchronous in-process publication. Events are observability facts, not commands or authoritative state. The external serialization follows CloudEvents 1.0 fields where applicable.

## Technical Consequences
Subscriber failures must be isolated and recorded. No replay, durability, ordering across processes, or exactly-once claim is made.

## Research Consequences
RG-ARCH-002 must define delivery guarantees before any broker selection.

## Future Migration Strategy
Add a broker adapter behind the port after requirements and migration/replay tests; do not alter domain event meanings silently.

## Related Documents
INTERFACE-CONTRACTS, SEQUENCE-DIAGRAMS, SRS-ARCH-001.

## Dependencies
No runtime dependency for Sprint 1.
