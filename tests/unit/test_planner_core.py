from core.contracts.validation import ContractValidator
from planner.capabilities import Capability, CapabilityRegistry
from planner.core import PlannerCore
from planner.specification import ActionSpec, PlanSpecification, TaskSpec

CUBE_SCHEMA = "https://daedalus.local/blender/create-cube/0.1.0"


def _registry() -> CapabilityRegistry:
    return CapabilityRegistry([Capability("blender.scene", frozenset({"create_cube"}))])


def _task(task_id: str, deps: tuple[str, ...] = ()) -> TaskSpec:
    return TaskSpec(
        id=task_id,
        kind="tool_action",
        actions=(ActionSpec("blender.scene", "create_cube", CUBE_SCHEMA, {}, 60000),),
        depends_on=deps,
    )


def _spec(*tasks: TaskSpec) -> PlanSpecification:
    return PlanSpecification(
        goal_id="goal-001",
        run_id="run-001",
        correlation_id="corr-001",
        created_at="2026-07-11T12:00:00Z",
        tasks=tasks,
    )


def test_compiles_valid_specification() -> None:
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
                        "blender.scene",
                        "create_cube",
                        CUBE_SCHEMA,
                        {"name": "C"},
                        60000,
                        id="action-001",
                    ),
                ),
            ),
        ),
    )
    result = PlannerCore(_registry()).compile(spec)
    assert result.ok
    assert result.plan is not None
    assert result.execution_order == ("task-001",)
    assert result.plan["tasks"][0]["action_ids"] == ["action-001"]


def test_compiled_plan_is_contract_valid() -> None:
    result = PlannerCore(_registry()).compile(_spec(_task("task-001")))
    assert result.plan is not None
    ContractValidator().validate("plan", result.plan)  # must not raise


def test_unknown_capability_is_rejected_not_invented() -> None:
    spec = _spec(
        TaskSpec(
            id="task-001",
            kind="tool_action",
            actions=(ActionSpec("blender.scene", "explode_scene", CUBE_SCHEMA, {}, 1000),),
        )
    )
    result = PlannerCore(_registry()).compile(spec)
    assert not result.ok
    assert result.plan is None
    assert any(issue.code == "unknown_capability" for issue in result.validation.issues)


def test_cycle_specification_is_rejected() -> None:
    result = PlannerCore(_registry()).compile(
        _spec(_task("task-a", ("task-b",)), _task("task-b", ("task-a",)))
    )
    assert not result.ok
    assert result.execution_order == ()
    assert any(issue.code == "cycle" for issue in result.validation.issues)


def test_execution_order_is_deterministic() -> None:
    spec = _spec(_task("c", ("a",)), _task("b", ("a",)), _task("a"))
    first = PlannerCore(_registry()).compile(spec)
    second = PlannerCore(_registry()).compile(spec)
    assert first.ok
    assert first.execution_order == second.execution_order == ("a", "b", "c")
