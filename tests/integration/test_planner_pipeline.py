from core.contracts.validation import ContractValidator
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.specification import ActionSpec, PlanSpecification, TaskSpec


def test_declarative_specification_compiles_to_validated_plan() -> None:
    registry = CapabilityRegistry([Capability("blender.scene", frozenset({"create_cube"}))])
    spec = PlanSpecification(
        goal_id="goal-001",
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-11T12:00:00Z",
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

    result = PlannerCore(registry).compile(spec)

    assert result.ok
    assert result.plan is not None
    ContractValidator().validate("plan", result.plan)
    assert result.execution_order == ("task-001",)
