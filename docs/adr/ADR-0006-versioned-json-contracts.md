# ADR-0006 — Versioned JSON Contracts

- **Status:** Accepted for Sprint 1 Phase 1
- **Decision date:** 2026-07-11
- **Review trigger:** Before any `python-jsonschema` major upgrade or incompatible schema change

## Problem Statement
Cross-module and cross-process data needs implementation-neutral validation and compatibility rules.

## Context and Requirements
ARCH-NFR-002, ARCH-NFR-004, ARCH-SR-001, and Blender JSON process isolation.

## Alternatives
1. Python-native objects only.
2. Protocol Buffers.
3. JSON Schema Draft 2020-12 envelopes with adapter-specific payload schemas.

## Trade-offs
Python types couple runtimes. Protobuf provides strong tooling but adds compiler/schema infrastructure before need. JSON Schema is human-readable and matches Sprint-1 files, but semantic validation still requires code and discipline.

## Chosen Solution
Use JSON Schema Draft 2020-12 for released envelopes with `python-jsonschema>=4,<5`. Use Semantic Versioning for contracts; reject unsupported major versions. Keep adapter payload schemas separate. Canonical serialization uses the DAEDALUS Deterministic JSON Profile: UTF-8, sorted keys, compact separators, finite numbers only, and duplicate-key rejection during parsing. RFC 8785 is deferred.

## Technical Consequences
Canonicalization, reference resolution, format validation, compatibility fixtures, and schema immutability must be tested. Schema URLs are identifiers and need not imply network retrieval.

## Research Consequences
Benchmark and binary format research is deferred until measured scale requires it.

## Future Migration Strategy
Add alternate encodings only if they preserve the logical contract and have conformance tests.

## Related Documents
DATA-CONTRACTS, schema directory, official JSON Schema and SemVer references.

## Dependencies
A standards-compliant validator selected during implementation dependency review.
