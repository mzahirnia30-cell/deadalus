import pytest

from uncertainty.engine import DecisionAssessment, Risk, UncertaintyEngine, classify_zone


def _assess(**overrides: object) -> DecisionAssessment:
    defaults: dict = {
        "decision": "Adopt jsonschema Draft 2020-12 for contracts",
        "evidence_level": "A",
        "familiarity": 0.8,
        "validation_plan": ("unit tests validate all seven contracts",),
    }
    defaults.update(overrides)
    return UncertaintyEngine().assess(**defaults)


def test_assessment_contains_all_required_fields() -> None:
    assessment = _assess(
        unknown_factors=("long-term maintenance of referencing lib",),
        risks=(Risk("schema drift", "medium", "medium"),),
    )
    record = assessment.to_record()
    for key in (
        "decision",
        "confidence",
        "evidence_level",
        "unknown_factors",
        "risks",
        "validation_plan",
        "zone",
    ):
        assert key in record
    assert "not a measured probability" in record["confidence_semantics"]


def test_validation_plan_is_mandatory() -> None:
    with pytest.raises(ValueError, match="validation plan"):
        _assess(validation_plan=())


def test_empty_decision_rejected() -> None:
    with pytest.raises(ValueError):
        _assess(decision="  ")


def test_confidence_decreases_with_unknowns_and_risk() -> None:
    base = _assess().confidence
    with_unknowns = _assess(unknown_factors=("u1", "u2")).confidence
    with_risk = _assess(risks=(Risk("bad", "high", "high"),)).confidence
    assert with_unknowns < base
    assert with_risk < base


def test_confidence_ordered_by_evidence_level() -> None:
    a = _assess(evidence_level="A").confidence
    b = _assess(evidence_level="B").confidence
    c = _assess(evidence_level="C").confidence
    assert a > b > c
    assert c >= 0 and a <= 100


def test_zone_classification_table() -> None:
    assert classify_zone(familiarity=0.9, max_risk="low") == "comfort"
    assert classify_zone(familiarity=0.5, max_risk="medium") == "learning"
    assert classify_zone(familiarity=0.2, max_risk="low") == "growth"
    assert classify_zone(familiarity=0.2, max_risk="high") == "fear"
    assert classify_zone(familiarity=0.9, max_risk="critical") == "fear"


def test_zone_familiarity_bounds_enforced() -> None:
    with pytest.raises(ValueError):
        classify_zone(familiarity=1.5, max_risk="low")


def test_assessment_is_deterministic() -> None:
    assert _assess() == _assess()
