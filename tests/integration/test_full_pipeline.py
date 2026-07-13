"""End-to-end Phase 1 + Phase 2 pipeline.

Goal -> structured specification -> planner -> semantic + lifecycle validation
-> deterministic simulation -> trace lifecycle validation -> observed-state
validation report -> uncertainty assessment -> observability records.
"""

from pathlib import Path

from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.observability.history import DecisionRecordLog, ValidationHistory
from core.validation.lifecycle import TraceLifecycleValidator, validate_plan_lifecycle
from core.validation.report import ValidationReportBuilder
from executor.adapters import AdapterRegistry, SimulatedAdapter
from executor.simulator import ExecutionSimulator
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.goal_parser import StructuredGoalParser
from planner.specification import ActionSpec, PlanSpecification, TaskSpec
from uncertainty.engine import Risk, UncertaintyEngine

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"


def test_goal_to_validation_report_pipeline() -> None:
    history = ValidationHistory()
    decisions = DecisionRecordLog()

    # 1) Structured goal intake — no natural-language interpretation.
    goal_payload = load_json(FIXTURES / "goal.valid.json")
    goal = StructuredGoalParser().parse(goal_payload)

    # 2) Caller-authored declarative specification (the planner invents nothing).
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
                        id="action-001",
                    ),
                ),
            ),
        ),
    )

    # 3) Deterministic planning + semantic validation.
    plan_result = PlannerCore(capabilities).compile(spec, goal=goal_payload)
    history.append(
        subject="plan-goal-001",
        stage="semantic",
        ok=plan_result.ok,
        issue_count=len(plan_result.validation.issues),
    )
    assert plan_result.ok
    assert plan_result.plan is not None
    assert plan_result.execution_order == ("task-001",)

    # 4) Pre-execution lifecycle validation.
    lifecycle_issues = validate_plan_lifecycle(plan_result.plan)
    history.append(
        subject="plan-goal-001",
        stage="lifecycle",
        ok=not lifecycle_issues,
        issue_count=len(lifecycle_issues),
    )
    assert lifecycle_issues == ()

    # 5) Deterministic, side-effect-free simulation via the adapter seam.
    adapters = AdapterRegistry([SimulatedAdapter("blender.scene", {"create_cube"})])
    simulation = ExecutionSimulator(adapters).simulate(plan_result.plan)
    assert simulation.ok
    assert simulation.trace is not None
    ContractValidator().validate("execution-trace", simulation.trace)

    # 6) Trace lifecycle validation against the plan.
    trace_result = TraceLifecycleValidator().validate(simulation.trace, plan=plan_result.plan)
    history.append(
        subject=simulation.trace["id"],
        stage="trace-lifecycle",
        ok=trace_result.ok,
        issue_count=len(trace_result.issues),
    )
    assert trace_result.ok, trace_result.issues

    # 7) Observed-state validation report against the goal's success criteria.
    outcome = ValidationReportBuilder().build(goal=goal_payload, trace=simulation.trace)
    history.append(
        subject=outcome.report["id"],
        stage="observed",
        ok=outcome.valid,
        issue_count=sum(1 for check in outcome.report["checks"] if check["status"] != "PASSED"),
    )
    assert outcome.valid
    assert outcome.report["status"] == "PASSED"
    assert outcome.observations  # ADR-0004: at least one observation backs the report
    assert outcome.confidence <= 0.7  # simulated evidence is capped

    # 8) Uncertainty assessment for the "plan is executable" decision.
    assessment = UncertaintyEngine().assess(
        decision="plan-goal-001 is executable against the registered capabilities",
        evidence_level="B",  # simulation, not real-world observation
        familiarity=0.8,
        unknown_factors=("real Blender adapter behavior is unobserved",),
        risks=(Risk("simulator diverges from real adapter", "medium", "medium"),),
        validation_plan=("execute against a real adapter and compare traces",),
    )
    decisions.append(assessment.to_record())
    assert 0 < assessment.confidence < 85
    assert assessment.zone == "learning"

    # 9) Observability: the full audit trail exists.
    assert [r.stage for r in history.records()] == [
        "semantic",
        "lifecycle",
        "trace-lifecycle",
        "observed",
    ]
    assert decisions.decisions()[0]["zone"] == "learning"


def test_pipeline_reports_failure_honestly() -> None:
    goal_payload = load_json(FIXTURES / "goal.valid.json")
    plan = load_json(FIXTURES / "plan.valid.json")
    adapters = AdapterRegistry(
        [SimulatedAdapter("blender.scene", {"create_cube"}, failing_action_types={"create_cube"})]
    )
    simulation = ExecutionSimulator(adapters).simulate(plan)
    assert not simulation.ok
    assert simulation.trace is not None

    outcome = ValidationReportBuilder().build(goal=goal_payload, trace=simulation.trace)
    assert not outcome.valid
    assert outcome.report["status"] == "FAILED"
    assert outcome.confidence == 0.0
