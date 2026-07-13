# ADR-0014 — `created_at` Validation Profile Tightening

- **Status:** Accepted (user approval granted 2026-07-13 via Engineering Equivalence Report EQ-12)
- **Decision date:** 2026-07-13
- **Review trigger:** Any change to the timestamp representation in contract envelopes, or adoption of a JSON Schema `FormatChecker`.

## Problem Statement

The four envelope schemas `goal`, `task`, `plan`, and `action` declare
`"created_at": {"type": "string", "format": "date-time"}`. Under JSON Schema
Draft 2020-12, `format` is **annotation-only** unless a format-assertion
vocabulary or a `FormatChecker` is enabled. The original Phase 1 validator
therefore accepted *any* string as `created_at`, contradicting ADR-0006, which
mandates tested timestamp validity, and undermining the deterministic temporal
rules in `core.validation.lifecycle`.

## Decision

Keep `format: "date-time"` as documentation and add an explicit assertion
pattern alongside it in the four affected schemas:

```
^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$
```

The `schema_version` stays `0.1.0`: this is a **validation-profile fix**, not a
contract redesign. No *conforming* producer (one that already emitted ISO 8601
UTC timestamps, as every fixture and every in-repo producer does) is affected.
Only instances that were accepted by accident — garbage strings in a field
documented as a timestamp — are now rejected.

## Alternatives

1. **Enable `jsonschema.FormatChecker` on the validator** — equivalent effect,
   but format checking in the `jsonschema` library depends on optional
   third-party packages for full `date-time` coverage, making acceptance
   environment-dependent. Rejected for determinism.
2. **Bump the four schemas to `0.2.0`** — rejected: semantic content of the
   contracts is unchanged; a version bump would force every envelope producer
   and the compatibility policy (ADR-0009) to churn for a fix that affects no
   conforming instance.
3. **Do nothing** — rejected: temporal lifecycle validation (ADR-0008 seam,
   `core.validation.lifecycle`) would operate on unvalidated strings.

## Risks and Mitigations

- *A future producer emits a valid RFC 3339 variant the pattern rejects (e.g.
  lowercase `z`, `+00:00` without colon)* → the pattern accepts the canonical
  uppercase-`Z`/offset forms used across the platform; a widening would be a
  compatible relaxation handled by a schema patch and test.
- *Silent divergence from the recovered original* → recorded here and in the
  Engineering Equivalence Report (EQ-12), which the user approved.

## Validation Strategy

Covered by the contract test suite: all `*.valid.json` fixtures pass; the
lifecycle tests exercise timestamp ordering on top of the asserted format.
Gate: `ruff`, `mypy --strict`, `pytest` green.

## Related Documents

[ADR-0006 Versioned JSON contracts](ADR-0006-versioned-json-contracts.md) ·
[ADR-0008 Semantic validation layer](ADR-0008-semantic-validation-layer.md) ·
[ADR-0009 Contract compatibility policy](ADR-0009-contract-compatibility-policy.md) ·
[Equivalence report EQ-12](../assessment/2026-07-13-engineering-equivalence-report.md)
