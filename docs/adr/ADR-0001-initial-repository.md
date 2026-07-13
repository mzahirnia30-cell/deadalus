# ADR-0001: Initial Repository and Bootstrap Architecture

- **Status:** Accepted for bootstrap
- **Review date:** 2026-10-11

## Problem Statement
DAEDALUS needs a reproducible baseline before product implementation.

## Context and Requirements
The repository must separate governed knowledge, core code, adapters, tests, prototypes, experiments, and automation while remaining small enough for an MVP. See EBP-REQ-001 through EBP-REQ-003.

## Alternatives
1. Flat repository: simple but weak boundaries.
2. Full microservice layout: extensible but premature.
3. Modular monorepo: coherent, testable, and migratable.

## Trade-offs and Chosen Solution
Use a modular monorepo. It creates some empty scaffolding but avoids premature distributed-system complexity.

## Technical and Research Consequences
Module interfaces and product architecture remain intentionally undefined until requirements and prototype evidence exist.

## Future Migration Strategy
Extract independently deployable components only after measured scaling or isolation needs.

## Dependencies
Python 3.11+, Git, pytest for development.

## Related Documents
Requirements index, RTM, architecture index, risk register, and roadmap.
