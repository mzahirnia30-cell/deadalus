"""Unit tests for runtime platform (Phase 4)."""

from pathlib import Path

from core.contracts.serialization import load_json
from executor.adapters import AdapterRegistry
from integrations.blender.adapter import BlenderAdapter
from integrations.blender.translator import SceneTranslator
from runtime.engine import RuntimeEngine
from runtime.metrics import RuntimeMetrics
from runtime.observation import SceneObject, SceneState
from runtime.validation import RuntimeValidator

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"


def test_scene_translator_allowlists_ops() -> None:
    op = SceneTranslator().translate_action(
        {"id": "a1", "action_type": "create_cube", "parameters": {"name": "Cube"}}
    )
    assert op["op"] == "create_cube"
    plan = SceneTranslator().translate_plan_actions(
        [{"id": "a1", "action_type": "reset_scene", "parameters": {}}]
    )
    assert plan["schema_version"] == "0.1.0"


def test_blender_adapter_in_memory_create_cube() -> None:
    adapter = BlenderAdapter(mode="in_memory")
    outcome = adapter.execute(
        {
            "id": "action-001",
            "action_type": "create_cube",
            "parameters": {"name": "DAEDALUS_Cube"},
        }
    )
    assert outcome.ok
    assert adapter.observe_scene().has_object("DAEDALUS_Cube")
    assert adapter.is_simulated is True


def test_blender_adapter_subprocess_without_binary_fails_explicitly() -> None:
    adapter = BlenderAdapter(mode="subprocess", blender_executable=None)
    outcome = adapter.execute(
        {"id": "a1", "action_type": "create_cube", "parameters": {"name": "Cube"}}
    )
    assert not outcome.ok
    assert outcome.error is not None
    assert outcome.error["code"] == "BLENDER_NOT_CONFIGURED"


def test_runtime_engine_executes_plan() -> None:
    plan = load_json(FIXTURES / "plan.valid.json")
    adapters = AdapterRegistry([BlenderAdapter(mode="in_memory")])
    result = RuntimeEngine(adapters).execute(plan)
    assert result.ok
    assert result.trace is not None
    assert result.trace["simulated"] is True
    assert result.scene is not None
    assert result.observations


def test_object_exists_validation() -> None:
    goal = load_json(FIXTURES / "goal.valid.json")
    # Extend criteria with object_exists for EQ-18 coverage.
    goal = {
        **goal,
        "success_criteria": [
            *goal["success_criteria"],
            {
                "criterion_id": "cube-in-scene",
                "kind": "object_exists",
                "expected": "DAEDALUS_Cube",
            },
        ],
    }
    plan = load_json(FIXTURES / "plan.valid.json")
    # Ensure create_cube uses the expected name.
    for action in plan["actions"]:
        if action["action_type"] == "create_cube":
            action["parameters"] = {"name": "DAEDALUS_Cube"}

    adapters = AdapterRegistry([BlenderAdapter(mode="in_memory")])
    runtime = RuntimeEngine(adapters).execute(plan)
    assert runtime.ok and runtime.trace is not None

    validation = RuntimeValidator().validate(
        goal=goal,
        trace=runtime.trace,
        scene=runtime.scene,
        scene_observations=runtime.observations,
    )
    assert validation.valid
    kinds = {c["criterion_id"]: c["status"] for c in validation.report["checks"]}
    assert kinds["cube-in-scene"] == "PASSED"


def test_object_exists_fails_when_missing() -> None:
    scene = SceneState(objects={"Other": SceneObject(name="Other")})
    result = RuntimeValidator()._check(
        {"criterion_id": "x", "kind": "object_exists", "expected": "Missing"},
        {"final_state": "SUCCEEDED", "events": []},
        [],
        scene,
    )
    assert result["status"] == "FAILED"


def test_runtime_metrics_snapshot() -> None:
    metrics = RuntimeMetrics()
    metrics.record_run(ok=True, action_count=2, observation_count=1)
    metrics.record_run(ok=False, action_count=1, observation_count=0)
    snapshot = {sample.name: sample for sample in metrics.snapshot()}
    assert snapshot["runtime_runs"].value == 2.0
    assert snapshot["runtime_success_rate"].value == 0.5
