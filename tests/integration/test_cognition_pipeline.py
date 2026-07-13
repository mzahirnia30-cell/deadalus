"""End-to-end cognition pipeline wired to the Phase 1/2 execution pipeline."""

from pathlib import Path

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
from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.validation.report import ValidationReportBuilder
from executor.adapters import AdapterRegistry, SimulatedAdapter
from executor.simulator import ExecutionSimulator
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.goal_parser import StructuredGoalParser
from planner.specification import ActionSpec, PlanSpecification, TaskSpec

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"
CREATED_AT = "2026-07-11T12:00:00Z"


def test_execution_to_cognition_pipeline() -> None:
    goal_payload = load_json(FIXTURES / "goal.valid.json")
    goal = StructuredGoalParser().parse(goal_payload)
    capabilities = CapabilityRegistry(
        [
            Capability(
                "blender.scene",
                frozenset({"create_cube"}),
                risk_level="low",
                validation_method="simulation",
            )
        ]
    )
    spec = PlanSpecification(
        goal_id=goal.id,
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=goal.created_at,
        tasks=(
            TaskSpec(
                id="task-001",
                kind="tool_action",
                actions=(
                    ActionSpec(
                        capability_id="blender.scene",
                        action_type="create_cube",
                        payload_schema="https://daedalus.local/blender/create-cube/0.1.0",
                        parameters={"name": "DAEDALUS_Cube"},
                        timeout_ms=60000,
                    ),
                ),
            ),
        ),
    )
    plan_result = PlannerCore(capabilities).compile(spec, goal=goal_payload)
    assert plan_result.ok and plan_result.plan is not None

    adapters = AdapterRegistry([SimulatedAdapter("blender.scene", {"create_cube"})])
    simulation = ExecutionSimulator(adapters).simulate(plan_result.plan)
    assert simulation.ok and simulation.trace is not None

    validation = ValidationReportBuilder().build(goal=goal_payload, trace=simulation.trace)
    assert validation.valid

    snapshot = ExecutionSnapshot(
        execution_id=str(simulation.trace["id"]),
        goal=goal_payload,
        plan=plan_result.plan,
        trace=simulation.trace,
        validation_report=validation.report,
        confidence=int(validation.confidence * 100),
        duration_ms=100,
        planner_version="0.1.0",
        capability_versions=(("blender.scene", "0.1.0"),),
        execution_order=plan_result.execution_order,
    )

    experience_store = ExperienceStore()
    experience = ExperienceBuilder().build(snapshot)
    experience_store.append(experience)
    assert experience["outcome"] == "success"

    reflection = ReflectionEngine().reflect(experience)
    learning = LearningManager()
    proposal = learning.propose_from_reflection(reflection, confidence=70)
    approved = None
    entry_id = None
    if proposal is not None:
        approved = learning.approve(proposal["id"])
        consolidation = KnowledgeConsolidationPipeline()
        entry_id = consolidation.register(approved)
        assert entry_id == approved["id"]

    confidence = ConfidenceCalibrator().calibrate(
        subject="pipeline",
        outcome="success",
        evidence=("integration test",),
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=CREATED_AT,
    )
    growth = GrowthStateManager().classify(
        GrowthSignals(
            subject="pipeline",
            confidence=confidence["new_confidence"],
            failure_rate=0.0,
            novelty=0.2,
            risk_level="low",
            historical_success_rate=1.0,
            evidence_strength="B",
        ),
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=CREATED_AT,
    )

    meta = MetaCognitionEngine().evaluate(
        experiences=experience_store.list_records(),
        reflections=[reflection],
        capability_ids=["blender.scene"],
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=CREATED_AT,
    )
    research_tasks = ResearchEngine().from_meta_cognition(meta, created_at=CREATED_AT)

    metrics = MetricsCollector().snapshot(
        experiences=experience_store.list_records(),
        knowledge_count=1 if entry_id else 0,
        capability_count=1,
        research_completed=0,
        research_total=len(research_tasks),
        debt_score=0.1,
        confidence_records=[confidence],
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=CREATED_AT,
    )

    memory = EngineeringMemory()
    if entry_id and approved:
        memory.record(
            category="knowledge",
            subject=entry_id,
            content={"state": approved["proposed_state"]},
            traceability=(f"experience:{experience['id']}", f"reflection:{reflection['id']}"),
        )

    ImprovementProposalEngine().propose(
        title="Implement object_exists against runtime adapter",
        evidence=("trace-only criteria today",),
        expected_benefit="scene-state validation",
        risk_analysis="adapter coupling",
        validation_plan=("land runtime adapter first",),
        implementation_recommendation="Phase 4 runtime platform",
        subsystem="runtime",
        run_id=goal.run_id,
        correlation_id=goal.correlation_id,
        created_at=CREATED_AT,
    )

    validator = ContractValidator()
    for name, payload in (
        ("experience-record", experience),
        ("reflection-report", reflection),
        ("confidence-calibration", confidence),
        ("growth-state", growth),
        ("meta-cognition-report", meta),
        ("engineering-metrics", metrics),
    ):
        validator.validate(name, payload)
    if approved:
        validator.validate("knowledge-proposal", approved)

    assert growth["zone"] in ("comfort", "learning")
    assert metrics["execution_success_rate"] == 1.0
