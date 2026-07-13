from pathlib import Path
from typing import Any

from core.contracts.serialization import load_json
from core.contracts.validation import ContractValidator
from core.validation.lifecycle import TraceLifecycleValidator
from executor.adapters import AdapterRegistry, SimulatedAdapter
from executor.simulator import ExecutionSimulator


def _adapters(**kwargs: Any) -> AdapterRegistry:
    return AdapterRegistry([SimulatedAdapter("blender.scene", {"create_cube"}, **kwargs)])


def test_valid_plan_simulates_successfully(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    result = ExecutionSimulator(_adapters()).simulate(plan)
    assert result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "SUCCEEDED"
    assert result.trace["simulated"] is True


def test_trace_is_contract_valid_and_lifecycle_consistent(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    result = ExecutionSimulator(_adapters()).simulate(plan)
    assert result.trace is not None
    ContractValidator().validate("execution-trace", result.trace)
    lifecycle = TraceLifecycleValidator().validate(result.trace, plan=plan)
    assert lifecycle.ok, lifecycle.issues


def test_simulation_is_deterministic(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    simulator = ExecutionSimulator(_adapters())
    assert simulator.simulate(plan).trace == simulator.simulate(plan).trace


def test_failing_action_fails_plan_with_detail(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    result = ExecutionSimulator(_adapters(failing_action_types={"create_cube"})).simulate(plan)
    assert not result.ok
    assert result.trace is not None
    assert result.trace["final_state"] == "FAILED"
    failures = [e for e in result.trace["events"] if e["event_type"] == "action_failed"]
    assert failures and failures[0]["detail"]["code"] == "SIMULATED_FAILURE"


def test_missing_adapter_is_explicit_failure(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.valid.json")
    result = ExecutionSimulator(AdapterRegistry()).simulate(plan)
    assert not result.ok
    assert result.trace is not None
    failures = [e for e in result.trace["events"] if e["event_type"] == "action_failed"]
    assert failures and failures[0]["detail"]["code"] == "NO_ADAPTER"


def test_dependent_task_is_skipped_after_failure() -> None:
    plan = {
        "id": "plan-x",
        "run_id": "run-001",
        "correlation_id": "corr-001",
        "created_at": "2026-07-11T12:00:00Z",
        "tasks": [
            {"id": "t1", "depends_on": [], "action_ids": ["a1"]},
            {"id": "t2", "depends_on": ["t1"], "action_ids": []},
        ],
        "actions": [
            {
                "id": "a1",
                "task_id": "t1",
                "capability_id": "blender.scene",
                "action_type": "create_cube",
                "parameters": {},
            }
        ],
    }
    result = ExecutionSimulator(_adapters(failing_action_types={"create_cube"})).simulate(plan)
    assert result.trace is not None
    skipped = [e for e in result.trace["events"] if e["event_type"] == "task_skipped"]
    assert [e["task_id"] for e in skipped] == ["t2"]


def test_cyclic_plan_is_rejected_before_simulation(contract_fixtures: Path) -> None:
    plan = load_json(contract_fixtures / "plan.cycle.json")
    result = ExecutionSimulator(_adapters()).simulate(plan)
    assert not result.ok
    assert result.trace is None
    assert any(issue.code == "cycle" for issue in result.issues)
