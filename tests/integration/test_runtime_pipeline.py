"""Phase 4 integration: Goal → Plan → Runtime → Observation → Validation."""

from pathlib import Path

from cognition.experience.store import ExperienceBuilder, ExperienceStore
from cognition.interfaces.types import ExecutionSnapshot
from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from executor.adapters import AdapterRegistry
from integrations.blender.adapter import BlenderAdapter
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.goal_parser import StructuredGoalParser
from planner.specification import ActionSpec, PlanSpecification, TaskSpec
from runtime.engine import RuntimeEngine
from runtime.metrics import RuntimeMetrics
from runtime.validation import RuntimeValidator

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"


def test_goal_to_runtime_to_experience() -> None:
    goal_payload = load_json(FIXTURES / "goal.valid.json")
    goal_payload = {
        **goal_payload,
        "success_criteria": [
            *goal_payload["success_criteria"],
            {
                "criterion_id": "cube-in-scene",
                "kind": "object_exists",
                "expected": "DAEDALUS_Cube",
            },
        ],
    }
    goal = StructuredGoalParser().parse(goal_payload)
    capabilities = CapabilityRegistry(
        [
            Capability(
                "blender.scene",
                frozenset({"create_cube"}),
                risk_level="low",
                validation_method="runtime",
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
    plan_result = PlannerCore(capabilities).compile(spec, goal=goal_payload)
    assert plan_result.ok and plan_result.plan is not None

    adapters = AdapterRegistry([BlenderAdapter(mode="in_memory")])
    runtime = RuntimeEngine(adapters).execute(plan_result.plan)
    assert runtime.ok and runtime.trace is not None
    assert runtime.observations

    validation = RuntimeValidator().validate(
        goal=goal_payload,
        trace=runtime.trace,
        scene=runtime.scene,
        scene_observations=runtime.observations,
    )
    assert validation.valid

    metrics = RuntimeMetrics()
    metrics.record_run(
        ok=runtime.ok,
        action_count=1,
        observation_count=len(runtime.observations),
    )
    assert metrics.snapshot()[0].value == 1.0

    snapshot = ExecutionSnapshot(
        execution_id=str(runtime.trace["id"]),
        goal=goal_payload,
        plan=plan_result.plan,
        trace=runtime.trace,
        validation_report=validation.report,
        confidence=int(validation.confidence * 100),
        duration_ms=50,
        planner_version="0.1.0",
        capability_versions=(("blender.scene", "0.1.0"),),
        execution_order=plan_result.execution_order,
        observed_behaviour=("cube created in-memory",),
    )
    experience = ExperienceBuilder().build(snapshot)
    ExperienceStore().append(experience)
    ContractValidator().validate("experience-record", experience)
    ContractValidator().validate("execution-trace", runtime.trace)
    ContractValidator().validate("validation-report", validation.report)
