"""Unit tests for RuntimeEngine production integrity (validation + recovery)."""

from __future__ import annotations

from collections.abc import Mapping
from copy import deepcopy
from pathlib import Path
from typing import Any

from core.contracts.serialization import load_json
from executor.adapters import ActionOutcome, AdapterRegistry, ExecutionAdapter, SimulatedAdapter
from integrations.blender.adapter import BlenderAdapter
from runtime.engine import RuntimeEngine

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "contracts"

META = {
    "run_id": "run-integrity-001",
    "correlation_id": "corr-integrity-001",
    "created_at": "2026-07-13T12:00:00Z",
}


def _valid_plan(**overrides: Any) -> dict[str, Any]:
    plan = load_json(FIXTURES / "plan.valid.json")
    assert isinstance(plan, dict)
    plan = deepcopy(plan)
    plan.update(overrides)
    return plan


def _sim_plan(*, capability_id: str = "sim.tool", action_type: str = "noop") -> dict[str, Any]:
    return {
        "schema_version": "0.1.0",
        "id": "plan-integrity-001",
        **META,
        "goal_id": "goal-integrity-001",
        "planner": {"name": "integrity", "version": "0.1.0"},
        "tasks": [
            {
                "schema_version": "0.1.0",
                "id": "task-001",
                **META,
                "goal_id": "goal-integrity-001",
                "kind": "tool_action",
                "depends_on": [],
                "state": "PENDING",
                "action_ids": ["action-001"],
            }
        ],
        "actions": [
            {
                "schema_version": "0.1.0",
                "id": "action-001",
                **META,
                "task_id": "task-001",
                "capability_id": capability_id,
                "action_type": action_type,
                "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
                "parameters": {},
                "timeout_ms": 1000,
            }
        ],
    }


class _BoomAdapter(ExecutionAdapter):
    def __init__(self, *, interrupt: bool = False) -> None:
        self._interrupt = interrupt
        self.calls = 0

    @property
    def capability_id(self) -> str:
        return "sim.tool"

    def supports(self, action_type: str) -> bool:
        return True

    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        self.calls += 1
        if self._interrupt:
            raise KeyboardInterrupt
        raise RuntimeError("controlled adapter boom")


class _NanAdapter(ExecutionAdapter):
    @property
    def capability_id(self) -> str:
        return "sim.tool"

    def supports(self, action_type: str) -> bool:
        return True

    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        return ActionOutcome(ok=True, output={"weird": float("nan")})


class _ToggleAdapter(ExecutionAdapter):
    def __init__(self) -> None:
        self.calls = 0

    @property
    def capability_id(self) -> str:
        return "sim.tool"

    def supports(self, action_type: str) -> bool:
        return True

    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        self.calls += 1
        if self.calls == 1:
            raise RuntimeError("first-call crash")
        return ActionOutcome(ok=True, output={"recovered": True, "call": self.calls})


def test_runtime_rejects_duplicate_task_ids() -> None:
    plan = _sim_plan()
    dup = deepcopy(plan["tasks"][0])
    plan["tasks"].append(dup)
    result = RuntimeEngine(AdapterRegistry([SimulatedAdapter("sim.tool", ["noop"])])).execute(plan)
    assert not result.ok
    assert result.trace is None
    assert any(i.code == "duplicate_task_id" for i in result.issues)


def test_runtime_rejects_duplicate_action_ids() -> None:
    plan = _sim_plan()
    dup = deepcopy(plan["actions"][0])
    dup["parameters"] = {"marker": "SHADOW"}
    plan["actions"].append(dup)
    result = RuntimeEngine(AdapterRegistry([SimulatedAdapter("sim.tool", ["noop"])])).execute(plan)
    assert not result.ok
    assert result.trace is None
    assert any(i.code == "duplicate_action_id" for i in result.issues)


def test_runtime_rejects_schema_invalid_plan_without_crash() -> None:
    bare = {"not": "a plan"}
    result = RuntimeEngine(AdapterRegistry()).execute(bare)
    assert not result.ok
    assert result.trace is None
    assert any(i.code == "schema" for i in result.issues)

    meta_invalid = _sim_plan()
    del meta_invalid["goal_id"]
    del meta_invalid["planner"]
    result2 = RuntimeEngine(AdapterRegistry([SimulatedAdapter("sim.tool", ["noop"])])).execute(
        meta_invalid
    )
    assert not result2.ok
    assert result2.trace is None
    assert any(i.code == "schema" for i in result2.issues)


def test_adapter_exception_emits_failed_trace() -> None:
    boom = _BoomAdapter()
    engine = RuntimeEngine(AdapterRegistry([boom]))
    result = engine.execute(_sim_plan())
    assert not result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "FAILED"
    failed = [e for e in result.trace["events"] if e["event_type"] == "action_failed"]
    assert failed and failed[0]["detail"]["code"] == "ADAPTER_EXCEPTION"


def test_adapter_interrupt_emits_failed_trace() -> None:
    boom = _BoomAdapter(interrupt=True)
    result = RuntimeEngine(AdapterRegistry([boom])).execute(_sim_plan())
    assert not result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "FAILED"
    failed = [e for e in result.trace["events"] if e["event_type"] == "action_failed"]
    assert failed and failed[0]["detail"]["code"] == "ADAPTER_INTERRUPTED"


def test_non_finite_adapter_output_rejected() -> None:
    result = RuntimeEngine(AdapterRegistry([_NanAdapter()])).execute(_sim_plan())
    assert not result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "FAILED"
    failed = [e for e in result.trace["events"] if e["event_type"] == "action_failed"]
    assert failed and failed[0]["detail"]["code"] == "NON_FINITE_OUTPUT"
    # Ensure NaN never entered the durable trace payload.
    for event in result.trace["events"]:
        detail = event.get("detail")
        if isinstance(detail, dict):
            assert not any(isinstance(v, float) and v != v for v in detail.values())


def test_hard_crash_then_recover_same_engine() -> None:
    toggle = _ToggleAdapter()
    engine = RuntimeEngine(AdapterRegistry([toggle]))
    plan = _sim_plan()

    first = engine.execute(plan)
    assert not first.ok
    assert first.trace is not None
    assert first.trace["final_state"] == "FAILED"

    second = engine.execute(plan)
    assert second.ok
    assert second.trace is not None
    assert second.trace["final_state"] == "SUCCEEDED"
    assert toggle.calls == 2


def test_soft_fail_then_recover_same_engine() -> None:
    adapters = AdapterRegistry(
        [SimulatedAdapter("sim.tool", ["noop"], failing_action_types={"noop"})]
    )
    engine = RuntimeEngine(adapters)
    plan = _sim_plan()
    first = engine.execute(plan)
    assert not first.ok
    assert first.trace is not None
    assert first.trace["final_state"] == "FAILED"

    adapters.register(SimulatedAdapter("sim.tool", ["noop"]))
    second = engine.execute(plan)
    assert second.ok
    assert second.trace is not None
    assert second.trace["final_state"] == "SUCCEEDED"


def test_blender_in_memory_still_succeeds() -> None:
    plan = _valid_plan()
    result = RuntimeEngine(AdapterRegistry([BlenderAdapter(mode="in_memory")])).execute(plan)
    assert result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "SUCCEEDED"
