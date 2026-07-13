# ADR-0013 — Uncertainty Engine and Learning Zones

- **Status:** Accepted for Phase 2
- **Decision date:** 2026-07-13
- **Review trigger:** First calibration data (decisions whose outcomes are later measured), or any use of confidence scores for automated gating.

## Problem Statement
Phase 2 requires every major decision to carry a confidence score, evidence level, unknown factors, risk estimation, and a validation plan; and the framework requires each major task to identify its engineering state (Comfort / Learning / Growth / Fear). Without a single enforced structure, these degenerate into unfalsifiable vibes.

## Requirements Traceability
Phase 2 protocol item 5 ("Uncertainty Engine") and the Learning/Growth zone model; governance Evidence Standard ("weak evidence → state uncertainty explicitly"; evidence grades A/B/C).

## Alternatives (with evidence grades)
1. **Free-text uncertainty notes in ADRs only** — rejected: unqueryable, unenforceable. (Grade B.)
2. **Probabilistic model (calibrated Bayesian scoring)** — rejected for now: no calibration data exists; presenting uncalibrated numbers as probabilities would violate the evidence standard. (Grade B.)
3. **Deterministic heuristic assessment with mandatory fields and honest labeling** — chosen. (Grade B: heuristic is documented, monotonicity-tested, and explicitly labeled "estimate, not a measurement".)

## Chosen Solution
`uncertainty.engine.UncertaintyEngine.assess()` produces a frozen `DecisionAssessment` with: decision statement, confidence 0–100 (base by evidence grade A/B/C, reduced by declared unknowns and high-exposure risks, clamped), evidence level, unknown factors, risks (likelihood × impact), **mandatory non-empty validation plan** (assessment is refused without one), zone, and rationale. `classify_zone(familiarity, max_risk)` implements a deterministic zone table: critical risk → fear; high risk + low familiarity → fear; high familiarity + low risk → comfort; moderate familiarity → learning; low familiarity on manageable risk → growth. `to_record()` serializes into `core.observability.DecisionRecordLog`.

## Trade-offs
Heuristic scores are not calibrated probabilities; they buy consistency and comparability, not truth. The record structure forces the *inputs* (evidence, unknowns, risks, plan) to be explicit, which is where the real value is. Formula changes are cheap and isolated.

## Risk Analysis
- *Score misuse as a measured probability* → every record embeds `confidence_semantics: "heuristic estimate…"`.
- *Zone gaming via understated risk* → zone derives from declared risks; understating risk is a governance violation visible in the decision log.

## Validation Plan
Unit tests: required fields present, mandatory validation plan enforced, monotonicity (more unknowns/risk → lower confidence; A > B > C), zone table, bounds, determinism. All green (`tests/unit/test_uncertainty.py`). Calibration against real outcomes is an open research task (see `docs/LEARNING-ZONES.md`).
