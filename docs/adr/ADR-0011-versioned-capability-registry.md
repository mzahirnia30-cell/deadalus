# ADR-0011 — Versioned Capability Registry

- **Status:** Accepted for Phase 2
- **Decision date:** 2026-07-13
- **Review trigger:** First real (non-simulated) adapter registration, or a second version of any capability in active use.

## Problem Statement
Phase 1's registry (`planner.capabilities`) knew only a capability id and its action types. Phase 2 requires capabilities to be **versioned, discoverable, and replaceable**, each declaring its input contract, output contract, risk level, and validation method, so that planning and execution decisions can be risk-aware and capability swaps need no core change.

## Requirements Traceability
Phase 2 protocol item 2 ("Capability Registry — versioned capabilities with name, version, input contract, output contract, risk level, validation method; discoverable and replaceable"); `INTERFACE-CONTRACTS.md` Tool Adapter port ("adapter contract SemVer, capability ID, action schema URI").

## Alternatives (with evidence grades)
1. **New separate `CapabilityDescriptor` type + parallel registry** — rejected: duplicates the lookup surface and forces every Phase 1 call site to change. (Grade B: internal analysis.)
2. **Store capability metadata in a JSON contract envelope** — deferred: a `capability` wire contract is useful once capabilities cross process boundaries; premature now. (Grade B.)
3. **Extend the existing frozen dataclass with defaulted fields** — chosen: `Capability(capability_id, action_types)` keeps its positional meaning; `version`, `input_contract`, `output_contract`, `risk_level`, `validation_method`, `description`, `tags` are additive with safe defaults. (Grade A: verified by keeping all Phase 1 tests unchanged and green.)

## Trade-offs
Defaults ("0.1.0", risk "low") could hide unset metadata; acceptable while all capabilities are simulated, and flagged for review at the first real adapter. Registration stays last-write-wins by id, which *is* the replaceability mechanism — no version negotiation until a real multi-version requirement exists.

## Chosen Solution
Extend `planner.capabilities.Capability` and `CapabilityRegistry` in place. Add deterministic discovery (`capabilities()`, `find_by_action()`) and risk gating (`riskier_than()`). The registry stays in-memory, I/O-free, and vendor-free.

## Risk Analysis
- *Metadata rot* (defaults never overridden) → mitigated by review trigger above.
- *Registry/adapters drift* → the simulator resolves adapters by the same `capability_id` the planner validated, so a missing adapter is an explicit `NO_ADAPTER` failure, never silence.

## Validation Plan
Unit tests: backward-compatible positional construction, replaceability (re-registration), deterministic discovery order, risk filtering. All green (see `tests/unit/test_capabilities.py`).
