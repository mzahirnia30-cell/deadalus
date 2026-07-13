"""Uncertainty engine: every major decision carries its uncertainty (ADR-0013).

A :class:`DecisionAssessment` bundles what governance requires of every major
decision: a confidence score, the evidence level behind it, the known unknown
factors, a risk estimate, a mandatory validation plan, and the learning zone
the work sits in (Comfort / Learning / Growth / Fear as engineering states,
see docs/LEARNING-ZONES.md).

Confidence here is a **deterministic heuristic estimate, not a measurement**:
it starts from the evidence grade (A/B/C, per the Evidence-Driven Research
Standard) and is reduced by declared unknowns and risk exposure. The formula is
documented and monotonicity-tested; scores must never be presented as measured
probabilities.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

Zone = Literal["comfort", "learning", "growth", "fear"]
EvidenceLevel = Literal["A", "B", "C"]
Severity = Literal["low", "medium", "high", "critical"]

_EVIDENCE_BASE: dict[str, int] = {"A": 85, "B": 65, "C": 40}
_SEVERITY_RANK: dict[str, int] = {"low": 0, "medium": 1, "high": 2, "critical": 3}
_UNKNOWN_PENALTY = 5
_RISK_PENALTY = 8


@dataclass(frozen=True, slots=True)
class Risk:
    """A single identified risk with a coarse likelihood/impact estimate."""

    description: str
    likelihood: Severity
    impact: Severity

    @property
    def exposure(self) -> int:
        """Coarse ordinal exposure (0–9): likelihood rank × impact rank."""
        return _SEVERITY_RANK[self.likelihood] * _SEVERITY_RANK[self.impact]


@dataclass(frozen=True, slots=True)
class DecisionAssessment:
    """The uncertainty record attached to one major decision."""

    decision: str
    confidence: int
    evidence_level: EvidenceLevel
    unknown_factors: tuple[str, ...]
    risks: tuple[Risk, ...]
    validation_plan: tuple[str, ...]
    zone: Zone
    rationale: str

    def to_record(self) -> dict[str, Any]:
        """Serialize for a decision log (plain JSON-compatible data)."""
        return {
            "decision": self.decision,
            "confidence": self.confidence,
            "confidence_semantics": "heuristic estimate (0-100), not a measured probability",
            "evidence_level": self.evidence_level,
            "unknown_factors": list(self.unknown_factors),
            "risks": [
                {
                    "description": risk.description,
                    "likelihood": risk.likelihood,
                    "impact": risk.impact,
                }
                for risk in self.risks
            ],
            "validation_plan": list(self.validation_plan),
            "zone": self.zone,
            "rationale": self.rationale,
        }


def classify_zone(*, familiarity: float, max_risk: Severity) -> Zone:
    """Classify work into a learning zone from familiarity (0–1) and worst risk.

    Deterministic table:

    * ``fear`` — critical risk always; high risk with low familiarity (< 0.4).
    * ``comfort`` — high familiarity (>= 0.75) and low risk.
    * ``learning`` — moderate familiarity (>= 0.4), risk at most medium; or
      high familiarity with medium/high risk.
    * ``growth`` — everything else: low familiarity on manageable risk.
    """
    if not 0.0 <= familiarity <= 1.0:
        raise ValueError(f"familiarity must be within [0, 1], got {familiarity}")
    if max_risk == "critical":
        return "fear"
    if max_risk == "high" and familiarity < 0.4:
        return "fear"
    if familiarity >= 0.75 and max_risk == "low":
        return "comfort"
    if familiarity >= 0.4:
        return "learning"
    if max_risk in ("low", "medium"):
        return "growth"
    return "learning"


class UncertaintyEngine:
    """Produce deterministic uncertainty assessments for major decisions."""

    def assess(
        self,
        *,
        decision: str,
        evidence_level: EvidenceLevel,
        familiarity: float,
        unknown_factors: tuple[str, ...] = (),
        risks: tuple[Risk, ...] = (),
        validation_plan: tuple[str, ...],
        rationale: str = "",
    ) -> DecisionAssessment:
        """Build an assessment; a non-empty validation plan is mandatory."""
        if not decision.strip():
            raise ValueError("decision must be a non-empty statement")
        if not validation_plan or not any(step.strip() for step in validation_plan):
            raise ValueError(
                "every major decision requires a non-empty validation plan "
                "(how we will know it was right)"
            )

        confidence = self._confidence(evidence_level, unknown_factors, risks)
        max_risk: Severity = "low"
        for risk in risks:
            if _SEVERITY_RANK[risk.impact] > _SEVERITY_RANK[max_risk]:
                max_risk = risk.impact
        zone = classify_zone(familiarity=familiarity, max_risk=max_risk)

        return DecisionAssessment(
            decision=decision,
            confidence=confidence,
            evidence_level=evidence_level,
            unknown_factors=tuple(unknown_factors),
            risks=tuple(risks),
            validation_plan=tuple(validation_plan),
            zone=zone,
            rationale=rationale,
        )

    @staticmethod
    def _confidence(
        evidence_level: EvidenceLevel,
        unknown_factors: tuple[str, ...],
        risks: tuple[Risk, ...],
    ) -> int:
        score = _EVIDENCE_BASE[evidence_level]
        score -= _UNKNOWN_PENALTY * len(unknown_factors)
        score -= sum(_RISK_PENALTY for risk in risks if risk.exposure >= 4)
        return max(0, min(100, score))
