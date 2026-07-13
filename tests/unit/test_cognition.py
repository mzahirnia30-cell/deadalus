"""Unit tests for cognitive kernels."""

from cognition.confidence.calibration import ConfidenceCalibrator
from cognition.experience.store import ExperienceBuilder, ExperienceStore
from cognition.growth.manager import GrowthStateManager
from cognition.interfaces.types import ExecutionSnapshot, GrowthSignals
from cognition.knowledge.consolidation import KnowledgeConsolidationPipeline
from cognition.learning.manager import LearningManager
from cognition.memory.store import EngineeringMemory
from cognition.metacognition.engine import MetaCognitionEngine
from cognition.metrics.collector import MetricsCollector
from cognition.proposals.improvement import ImprovementProposalEngine
from cognition.reflection.engine import ReflectionEngine
from cognition.research.engine import ResearchEngine


def _experience() -> dict:
    return {
        "schema_version": "0.1.0",
        "id": "exp-0001",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-13T10:00:00Z",
        "execution_id": "exec-001",
        "goal_id": "goal-001",
        "planner_version": "0.1.0",
        "capability_versions": [{"capability_id": "blender.scene", "version": "0.1.0"}],
        "execution_result": "succeeded",
        "validation_result": "passed",
        "confidence": 72,
        "duration_ms": 120,
        "errors": [],
        "warnings": [],
        "outcome": "success",
    }


def test_experience_store_append_only() -> None:
    store = ExperienceStore()
    record = _experience()
    store.append(record)
    assert store.count() == 1
    assert store.get("exp-0001") is not None


def test_experience_builder_from_snapshot() -> None:
    snapshot = ExecutionSnapshot(
        execution_id="exec-001",
        goal={
            "id": "goal-001",
            "run_id": "run-001",
            "correlation_id": "corr-001",
            "created_at": "2026-07-13T10:00:00Z",
        },
        plan={"tasks": [{}], "actions": [{}], "created_at": "2026-07-13T10:00:00Z"},
        trace={"final_state": "SUCCEEDED"},
        validation_report={"status": "PASSED"},
        confidence=80,
        duration_ms=50,
        planner_version="0.1.0",
        capability_versions=(("blender.scene", "0.1.0"),),
        execution_order=("task-001",),
    )
    built = ExperienceBuilder().build(snapshot)
    assert built["outcome"] == "success"


def test_reflection_engine_produces_report() -> None:
    report = ReflectionEngine().reflect(_experience())
    assert report["experience_id"] == "exp-0001"
    assert "what_happened" in report


def test_meta_cognition_unknowns_become_research_candidates() -> None:
    reflection = ReflectionEngine().reflect(_experience())
    meta = MetaCognitionEngine().evaluate(
        experiences=[_experience()],
        reflections=[reflection],
        capability_ids=["blender.scene"],
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-13T10:00:00Z",
    )
    assert meta["weakest_capability"] == "blender.scene"


def test_learning_manager_requires_evidence() -> None:
    reflection = {
        "id": "refl-1",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-13T10:00:00Z",
        "summary": "ok",
        "research_recommended": True,
        "assumptions_wrong": ["test assumption"],
        "surprises": [],
    }
    proposal = LearningManager().propose_from_reflection(reflection)
    assert proposal is not None
    assert proposal["approval_state"] == "pending"


def test_confidence_never_reaches_100() -> None:
    cal = ConfidenceCalibrator()
    for _ in range(20):
        cal.calibrate(
            subject="planner",
            outcome="success",
            evidence=("ok",),
            run_id="run-001",
            correlation_id="corr-001",
            created_at="2026-07-13T10:00:00Z",
        )
    assert cal.current("planner") <= 95


def test_growth_state_explainable() -> None:
    assessment = GrowthStateManager().classify(
        GrowthSignals(
            subject="planner",
            confidence=80,
            failure_rate=0.1,
            novelty=0.2,
            risk_level="low",
            historical_success_rate=0.9,
            evidence_strength="A",
        ),
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-13T10:00:00Z",
    )
    assert assessment["zone"] == "comfort"
    assert assessment["explanation"]


def test_metrics_snapshot_versioned() -> None:
    metrics = MetricsCollector().snapshot(
        experiences=[_experience()],
        knowledge_count=1,
        capability_count=1,
        research_completed=0,
        research_total=1,
        debt_score=2.0,
        confidence_records=[],
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-13T10:00:00Z",
    )
    assert metrics["metrics_version"] == "0.1.0"


def test_engineering_memory_traceable() -> None:
    mem = EngineeringMemory()
    entry_id = mem.record(
        category="lesson",
        subject="planner",
        content={"text": "deterministic ordering matters"},
        traceability=("exp-0001",),
    )
    assert mem.query(category="lesson")[0]["id"] == entry_id


def test_improvement_proposal_never_auto_applied() -> None:
    prop = ImprovementProposalEngine().propose(
        title="Improve validation",
        evidence=("failure observed",),
        expected_benefit="Higher accuracy",
        risk_analysis="Low",
        validation_plan=("add test",),
        implementation_recommendation="extend lifecycle rules",
        subsystem="validation",
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-13T10:00:00Z",
    )
    assert prop["approval_state"] == "pending"


def test_knowledge_consolidation_registers_approved() -> None:
    reflection = {
        "id": "refl-1",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-13T10:00:00Z",
        "summary": "ok",
        "research_recommended": True,
        "assumptions_wrong": ["assumption"],
        "surprises": [],
    }
    manager = LearningManager()
    proposal = manager.propose_from_reflection(reflection, confidence=65)
    assert proposal is not None
    approved = manager.approve(proposal["id"])
    pipeline = KnowledgeConsolidationPipeline()
    entry_id = pipeline.register(approved)
    assert entry_id == approved["id"]


def test_research_engine_creates_tasks() -> None:
    meta = MetaCognitionEngine().evaluate(
        experiences=[],
        reflections=[],
        capability_ids=[],
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-13T10:00:00Z",
    )
    tasks = ResearchEngine().from_meta_cognition(meta, created_at="2026-07-13T10:00:00Z")
    assert len(tasks) >= 1
