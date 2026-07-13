# ADR-0005 — Hexagonal Platform Kernel

- **Status:** Proposed
- **Review date:** Before Sprint-1 implementation

## Problem Statement
Core orchestration must not depend on Blender or model vendors while remaining small enough for Sprint 1.

## Context and Requirements
ARCH-NFR-001, ARCH-IR-001, ARCH-NFR-003, ARCH-NFR-005, and BLN-NFR-001 require replaceable boundaries.

## Alternatives
1. Direct core-to-Blender calls.
2. Generic service/microservice architecture.
3. Ports-and-adapters modular monolith.

## Trade-offs
Direct calls are simplest but create vendor coupling. Microservices add unjustified operations complexity. A modular monolith with ports adds contracts while retaining one-process simplicity.

## Chosen Solution
Use a ports-and-adapters modular monolith. Core domain contracts and orchestration depend inward; tool/model/storage details remain adapters selected at the composition root.

## Technical Consequences
Boundary tests are mandatory. No service mesh, broker, plugin loader, or dependency-injection framework is implied.

## Research Consequences
Validate abstraction quality with Blender before claiming applicability to other tools.

## Future Migration Strategy
A port may move across a process boundary without changing its domain contract, subject to transport-specific ADRs.

## Related Documents
ARCH-PLATFORM-001, DEPENDENCY-RULES, SRS-ARCH-001.

## Dependencies
None beyond language/module facilities.
