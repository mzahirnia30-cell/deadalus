# ADR-0009 — Contract Compatibility Policy

- **Status:** Accepted for Phase 2 (Executable Foundation increment)
- **Decision date:** 2026-07-12 (adopted into this repository 2026-07-13)
- **Review trigger:** First minor/patch revision of any contract, or introduction of a second supported major line.

## Problem Statement
ADR-0006 mandates Semantic Versioning for contracts and rejection of unsupported major versions, but Phase 1 only pinned an exact `schema_version` pattern (`^0\.1\.0$`) in each schema. The platform needs an explicit, testable *policy* for which versions are accepted, independent of any single schema's regex.

## Context and Requirements
Traces to the Phase 1/2 execution protocol ("no breaking changes without an ADR"; enforce supported contract versions) and ADR-0006. Must be deterministic and model-free, and must return explicit values rather than raising, per the `INTERFACE-CONTRACTS.md` common rules (`UNSUPPORTED_VERSION`).

## Alternatives
1. **Rely on each schema's regex only** — rejected: policy is then scattered across files and cannot express "accept 0.1.x" without editing frozen schemas.
2. **Full SemVer range matching (e.g. `^0.1`)** — deferred: not needed while a single exact version exists; adds surface area before need.
3. **Explicit allow-list now, with an opt-in major-line mode** — chosen.

## Trade-offs
An exact allow-list is strict and requires a deliberate update when `0.1.1` arrives, but it makes the supported set unambiguous and auditable. The `require_exact=False` major-line mode is available for controlled evolution without a rewrite.

## Chosen Solution
`core.versioning.compatibility.ContractCompatibilityChecker` parses SemVer strictly and, by default, accepts only the exact `supported_versions` set (`{"0.1.0"}`). It returns a `CompatibilityResult(contract, version, supported, reason)` and never raises for bad input. A `require_exact=False` policy tolerates a configured major line for future minor/patch revisions.

## Risks and Mitigations
- *Minor-version compatibility underspecified* → recorded here; exact mode is the safe default until a minor revision is proposed under a controlled requirement change.
- *Silent drift* → the supported set is data on an immutable policy object and is unit-tested.

## Validation Strategy
Unit tests cover exact match, unsupported version, invalid SemVer, missing `schema_version`, and the major-line mode. Consumed by the goal parser and the semantic validator.

## Related Documents
[ADR-0006 Versioned JSON contracts](ADR-0006-versioned-json-contracts.md) · [ADR-0008 Semantic validation layer](ADR-0008-semantic-validation-layer.md)
