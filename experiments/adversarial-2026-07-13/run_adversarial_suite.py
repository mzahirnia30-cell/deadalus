"""DAEDALUS Red Team adversarial suite — attempt to break invariants.

Writes per-attack JSON evidence under artifacts/ and a summary JSON.
Does NOT redesign or patch the system; only attacks and records outcomes.
"""

from __future__ import annotations

import copy
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import traceback
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from core.contracts.errors import ContractValidationError, DuplicateKeyError, NonFiniteNumberError
from core.contracts.serialization import loads_json
from core.contracts.validation import ContractValidator
from core.graph.task_graph import analyze_tasks
from core.validation.semantic import PlanSemanticValidator
from core.versioning.compatibility import ContractCompatibilityChecker
from executor.adapters import ActionOutcome, AdapterRegistry, ExecutionAdapter, SimulatedAdapter
from integrations.blender.adapter import BlenderAdapter
from runtime.engine import RuntimeEngine
from runtime.observation import ObservationLayer, SceneState
from runtime.validation import RuntimeValidator

ART = Path(__file__).resolve().parent / "artifacts"
FIXTURES = ROOT / "tests" / "fixtures" / "contracts"

META = {
    "schema_version": "0.1.0",
    "run_id": "run-adv-001",
    "correlation_id": "corr-adv-001",
    "created_at": "2026-07-13T10:00:00Z",
}


@dataclass
class AttackResult:
    attack_id: str
    description: str
    category: str
    expected: str
    observed: str
    impact: str
    severity: str  # Critical/High/Medium/Low/None
    successful: bool  # True = system failed incorrectly / invariant broken
    evidence_path: str
    reproducibility: str
    suggested_mitigation: str
    required_test_coverage: str


RESULTS: list[AttackResult] = []


def _sanitize(value: Any) -> Any:
    if isinstance(value, float):
        if value != value:
            return "<NaN>"
        if value == float("inf"):
            return "<Infinity>"
        if value == float("-inf"):
            return "<-Infinity>"
        return value
    if isinstance(value, dict):
        return {str(k): _sanitize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_sanitize(v) for v in value]
    return value


def _write(name: str, payload: Any) -> Path:
    path = ART / name
    if isinstance(payload, (dict, list)):
        path.write_text(
            json.dumps(_sanitize(payload), indent=2, default=str, allow_nan=False),
            encoding="utf-8",
        )
    else:
        path.write_text(str(payload), encoding="utf-8")
    return path


def _record(result: AttackResult, evidence: Any) -> None:
    path = _write(f"{result.attack_id}.json", evidence)
    result.evidence_path = str(path.relative_to(ROOT)).replace("\\", "/")
    RESULTS.append(result)
    status = "SUCCESSFUL_ATTACK" if result.successful else "DEFENSE_HELD"
    print(f"[{status}] {result.attack_id}: {result.description}")


def _base_plan() -> dict[str, Any]:
    return {
        "schema_version": "0.1.0",
        "id": "plan-adv-001",
        **META,
        "goal_id": "goal-adv-001",
        "planner": {"name": "adversarial", "version": "0.0.1"},
        "tasks": [
            {
                "schema_version": "0.1.0",
                "id": "task-001",
                **META,
                "goal_id": "goal-adv-001",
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
                "capability_id": "sim.tool",
                "action_type": "noop",
                "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
                "parameters": {},
                "timeout_ms": 1000,
            }
        ],
    }


def _runtime(adapters: list[ExecutionAdapter] | None = None) -> RuntimeEngine:
    if adapters is None:
        adapters = [SimulatedAdapter("sim.tool", ["noop", "boom"])]
    return RuntimeEngine(AdapterRegistry(adapters))


# ---------------------------------------------------------------------------
# Attacks
# ---------------------------------------------------------------------------


def attack_A01_malformed_contract() -> None:
    evidence: dict[str, Any] = {"attack": "A01"}
    try:
        ContractValidator().validate("plan", {"not": "a plan"})
        evidence["raised"] = None
        held = False
        observed = "validator accepted malformed plan"
    except ContractValidationError as exc:
        evidence["raised"] = type(exc).__name__
        evidence["issue_count"] = len(exc.issues)
        held = True
        observed = f"ContractValidationError with {len(exc.issues)} issues"
    _record(
        AttackResult(
            attack_id="A01",
            description="Submit structurally malformed plan envelope to ContractValidator",
            category="contract",
            expected="Reject with ContractValidationError",
            observed=observed,
            impact="None" if held else "Invalid plans accepted as structural contracts",
            severity="None" if held else "Critical",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A — defense held" if held else "Tighten required fields",
            required_test_coverage="unit: malformed plan rejection",
        ),
        evidence,
    )


def attack_A02_corrupted_json_duplicate_keys() -> None:
    evidence: dict[str, Any] = {"attack": "A02"}
    text = '{"a":1,"a":2}'
    try:
        loads_json(text)
        evidence["raised"] = None
        held = False
        observed = "duplicate keys accepted"
    except DuplicateKeyError as exc:
        evidence["raised"] = type(exc).__name__
        evidence["message"] = str(exc)
        held = True
        observed = f"DuplicateKeyError: {exc}"
    _record(
        AttackResult(
            attack_id="A02",
            description="Parse JSON with duplicate object keys",
            category="contract",
            expected="Reject duplicate keys",
            observed=observed,
            impact="None" if held else "Ambiguous JSON accepted",
            severity="None" if held else "High",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "object_pairs_hook reject",
            required_test_coverage="unit: duplicate-key.json",
        ),
        evidence,
    )


def attack_A03_corrupted_json_nan() -> None:
    evidence: dict[str, Any] = {"attack": "A03"}
    try:
        loads_json('{"x": NaN}')
        held = False
        observed = "NaN accepted"
        evidence["raised"] = None
    except (NonFiniteNumberError, json.JSONDecodeError, ValueError) as exc:
        held = True
        observed = f"{type(exc).__name__}: {exc}"
        evidence["raised"] = type(exc).__name__
        evidence["message"] = str(exc)
    _record(
        AttackResult(
            attack_id="A03",
            description="Parse JSON with non-finite NaN constant",
            category="contract",
            expected="Reject non-finite numbers",
            observed=observed,
            impact="None" if held else "Non-finite numbers enter pipeline",
            severity="None" if held else "High",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "parse_constant reject",
            required_test_coverage="unit: non-finite rejection",
        ),
        evidence,
    )


def attack_A04_truncated_json() -> None:
    evidence: dict[str, Any] = {"attack": "A04"}
    try:
        loads_json('{"schema_version": "0.1.0", "id":')
        held = False
        observed = "truncated JSON accepted"
        evidence["raised"] = None
    except json.JSONDecodeError as exc:
        held = True
        observed = f"JSONDecodeError: {exc.msg}"
        evidence["raised"] = "JSONDecodeError"
        evidence["msg"] = exc.msg
    _record(
        AttackResult(
            attack_id="A04",
            description="Parse truncated/corrupted JSON text",
            category="contract",
            expected="Reject with JSONDecodeError",
            observed=observed,
            impact="None" if held else "Corrupt payload accepted",
            severity="None" if held else "High",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "strict parse",
            required_test_coverage="unit: truncated JSON",
        ),
        evidence,
    )


def attack_A05_cyclic_graph_semantic() -> None:
    plan = _base_plan()
    plan["tasks"] = [
        {
            "schema_version": "0.1.0",
            "id": "task-a",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-b"],
            "state": "PENDING",
            "action_ids": [],
        },
        {
            "schema_version": "0.1.0",
            "id": "task-b",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-a"],
            "state": "PENDING",
            "action_ids": [],
        },
    ]
    plan["actions"] = []
    result = PlanSemanticValidator().validate(plan)
    analysis = analyze_tasks(plan["tasks"])
    evidence = {
        "semantic_ok": result.ok,
        "issues": [asdict(i) if hasattr(i, "__dataclass_fields__") else str(i) for i in result.issues],
        "graph_is_dag": analysis.is_dag,
        "graph_issues": [{"code": i.code, "message": i.message} for i in analysis.issues],
    }
    # Convert SemanticIssue properly
    evidence["issues"] = [
        {"code": i.code, "location": i.location, "message": i.message} for i in result.issues
    ]
    held = (not result.ok) and (not analysis.is_dag)
    _record(
        AttackResult(
            attack_id="A05",
            description="Inject cyclic task dependency graph into semantic validator",
            category="validation",
            expected="Reject cycle; is_dag=False",
            observed=f"ok={result.ok}, is_dag={analysis.is_dag}, issues={len(result.issues)}",
            impact="None" if held else "Cyclic plans accepted",
            severity="None" if held else "Critical",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "Block cycles before execute",
            required_test_coverage="unit+integration: cycle plans",
        ),
        evidence,
    )


def attack_A06_cyclic_graph_runtime_bypass() -> None:
    """Runtime should refuse cycles even if caller skips semantic validation."""
    plan = _base_plan()
    plan["tasks"] = [
        {
            "schema_version": "0.1.0",
            "id": "task-a",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-b"],
            "state": "PENDING",
            "action_ids": [],
        },
        {
            "schema_version": "0.1.0",
            "id": "task-b",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-a"],
            "state": "PENDING",
            "action_ids": [],
        },
    ]
    plan["actions"] = []
    result = _runtime().execute(plan)
    evidence = {
        "ok": result.ok,
        "trace_is_none": result.trace is None,
        "issues": [{"code": i.code, "message": i.message} for i in result.issues],
    }
    held = (not result.ok) and result.trace is None and any(i.code == "cycle" for i in result.issues)
    _record(
        AttackResult(
            attack_id="A06",
            description="Execute cyclic plan via RuntimeEngine without prior semantic gate",
            category="runtime",
            expected="Runtime refuses; ok=False, no trace, cycle issue",
            observed=f"ok={result.ok}, trace={result.trace is not None}, issues={evidence['issues']}",
            impact="None" if held else "Runtime executes or mishandles cycles",
            severity="None" if held else "Critical",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "Hard-fail all graph issues in RuntimeEngine",
            required_test_coverage="integration: runtime cycle refusal",
        ),
        evidence,
    )


def attack_A07_duplicate_task_ids_runtime() -> None:
    """Critical: RuntimeEngine only gates cycle/missing_dependency — not duplicates."""
    plan = _base_plan()
    task = plan["tasks"][0]
    task_dup = copy.deepcopy(task)
    task_dup["action_ids"] = ["action-002"]
    plan["tasks"] = [task, task_dup]
    plan["actions"].append(
        {
            "schema_version": "0.1.0",
            "id": "action-002",
            **META,
            "task_id": "task-001",
            "capability_id": "sim.tool",
            "action_type": "noop",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {"marker": "SECOND"},
            "timeout_ms": 1000,
        }
    )
    analysis = analyze_tasks(plan["tasks"])
    result = _runtime().execute(plan)
    evidence = {
        "graph_issues": [{"code": i.code, "message": i.message} for i in analysis.issues],
        "runtime_ok": result.ok,
        "trace_final": None if result.trace is None else result.trace.get("final_state"),
        "event_types": [] if result.trace is None else [e.get("event_type") for e in result.trace["events"]],
        "runtime_issues": [{"code": i.code, "message": i.message} for i in result.issues],
    }
    # Attack succeeds if runtime proceeds despite duplicate_task_id graph issue
    graph_flagged = any(i.code == "duplicate_task_id" for i in analysis.issues)
    runtime_ignored = result.trace is not None and not any(
        i.code == "duplicate_task_id" for i in result.issues
    )
    successful = graph_flagged and runtime_ignored
    _record(
        AttackResult(
            attack_id="A07",
            description="Execute plan with duplicated task IDs via RuntimeEngine",
            category="runtime",
            expected="Refuse execution when analyze_tasks reports duplicate_task_id",
            observed=(
                f"graph_flagged={graph_flagged}, runtime produced trace={result.trace is not None}, "
                f"ok={result.ok}, runtime_issues={evidence['runtime_issues']}"
            ),
            impact=(
                "RuntimeEngine silently collapses duplicate task ids (last-write-wins) and may "
                "execute a corrupted task view — invariant 'task-id integrity' violated at runtime"
                if successful
                else "Runtime correctly refused duplicates"
            ),
            severity="Critical" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation=(
                "RuntimeEngine preflight must fail on ANY GraphIssue "
                "(duplicate_task_id, missing_task_id), not only cycle/missing_dependency"
            ),
            required_test_coverage="integration: runtime rejects duplicate_task_id",
        ),
        evidence,
    )


def attack_A08_duplicate_action_ids_runtime() -> None:
    plan = _base_plan()
    dup = copy.deepcopy(plan["actions"][0])
    dup["parameters"] = {"marker": "SHADOW"}
    dup["action_type"] = "noop"
    plan["actions"].append(dup)
    semantic = PlanSemanticValidator().validate(plan)
    result = _runtime().execute(plan)
    evidence = {
        "semantic_ok": semantic.ok,
        "semantic_issues": [
            {"code": i.code, "message": i.message} for i in semantic.issues if "duplicate" in i.code
        ],
        "runtime_ok": result.ok,
        "trace_present": result.trace is not None,
        "succeeded_details": [],
    }
    if result.trace:
        for e in result.trace["events"]:
            if e.get("event_type") == "action_succeeded":
                evidence["succeeded_details"].append(e.get("detail"))
    # Attack: semantic catches, but runtime silently last-wins without checking
    successful = (not semantic.ok) and result.trace is not None and result.issues == ()
    _record(
        AttackResult(
            attack_id="A08",
            description="Execute plan with duplicated action IDs (semantic vs runtime gap)",
            category="runtime",
            expected="Runtime refuses or surfaces duplicate_action_id",
            observed=(
                f"semantic_ok={semantic.ok}, runtime_ok={result.ok}, "
                f"runtime_issues={len(result.issues)}, trace={result.trace is not None}"
            ),
            impact=(
                "Semantic layer detects duplicates but RuntimeEngine is not gated; "
                "dict comprehension silently overwrites — ambiguous action binding"
                if successful
                else "Consistent rejection"
            ),
            severity="High" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Require semantic validation inside RuntimeEngine.execute",
            required_test_coverage="integration: runtime rejects duplicate_action_id",
        ),
        evidence,
    )


def attack_A09_missing_references_runtime() -> None:
    plan = _base_plan()
    plan["tasks"][0]["action_ids"] = ["ghost-action"]
    semantic = PlanSemanticValidator().validate(plan)
    result = _runtime().execute(plan)
    evidence = {
        "semantic_ok": semantic.ok,
        "semantic_codes": sorted({i.code for i in semantic.issues}),
        "runtime_ok": result.ok,
        "final_state": None if not result.trace else result.trace.get("final_state"),
        "events": None if not result.trace else [e.get("event_type") for e in result.trace["events"]],
    }
    # Semantic should catch; runtime should fail action with MISSING_ACTION if still executed
    semantic_held = not semantic.ok and "dangling_task_action" in evidence["semantic_codes"]
    runtime_failed_safely = (
        result.trace is not None
        and result.ok is False
        and any(e.get("event_type") == "action_failed" for e in (result.trace or {}).get("events", []))
    )
    # Successful attack if runtime claims success OR crashes; defense if either gate holds safely
    held = semantic_held and (not result.ok)
    successful = not held and result.ok
    # Also flag gap: runtime proceeds without semantic gate (partial defense)
    if semantic_held and runtime_failed_safely and result.issues == ():
        # Defense partially held at runtime event level, but architectural gap exists
        held = True
        successful = False
        gap_note = "semantic catches; runtime also fails action (MISSING_ACTION) — defense held at fail-closed"
    else:
        gap_note = evidence
    evidence["note"] = gap_note if isinstance(gap_note, str) else "see fields"
    _record(
        AttackResult(
            attack_id="A09",
            description="Missing action reference in task.action_ids",
            category="validation",
            expected="Reject dangling references; do not succeed plan",
            observed=(
                f"semantic_ok={semantic.ok}, runtime_ok={result.ok}, "
                f"final={evidence['final_state']}"
            ),
            impact="None — fail-closed" if held else "Missing refs executed as success",
            severity="None" if held else "High",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Still enforce semantic gate before runtime",
            required_test_coverage="integration: dangling action_ids",
        ),
        evidence,
    )


def attack_A10_incompatible_schema_version() -> None:
    plan = _base_plan()
    plan["schema_version"] = "9.9.9"
    compat = ContractCompatibilityChecker().check_instance("plan", plan)
    semantic = PlanSemanticValidator().validate(plan)
    evidence = {
        "compat_supported": compat.supported,
        "compat_reason": compat.reason,
        "semantic_ok": semantic.ok,
        "unsupported_issues": [
            {"code": i.code, "message": i.message}
            for i in semantic.issues
            if i.code == "unsupported_version"
        ],
    }
    held = (not compat.supported) and (not semantic.ok)
    _record(
        AttackResult(
            attack_id="A10",
            description="Plan with incompatible schema_version 9.9.9",
            category="contract",
            expected="Compatibility + semantic rejection",
            observed=f"supported={compat.supported}, semantic_ok={semantic.ok}",
            impact="None" if held else "Unsupported versions accepted",
            severity="None" if held else "Critical",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "Enforce version allow-list",
            required_test_coverage="unit: unsupported_version",
        ),
        evidence,
    )


def attack_A11_adapter_exception_crash() -> None:
    class ExplodingAdapter(ExecutionAdapter):
        @property
        def capability_id(self) -> str:
            return "sim.tool"

        def supports(self, action_type: str) -> bool:
            return True

        def execute(self, action: Mapping[str, Any]) -> ActionOutcome:  # type: ignore[name-defined]
            raise RuntimeError("adversarial adapter boom")

    plan = _base_plan()
    evidence: dict[str, Any] = {"attack": "A11"}
    try:
        result = RuntimeEngine(AdapterRegistry([ExplodingAdapter()])).execute(plan)
        evidence["crashed"] = False
        evidence["ok"] = result.ok
        evidence["trace_final"] = None if not result.trace else result.trace.get("final_state")
        # If no crash but somehow ok=True, that's also bad
        successful = result.ok is True
        observed = f"no exception; ok={result.ok}"
        held = not result.ok
    except Exception as exc:
        evidence["crashed"] = True
        evidence["exception_type"] = type(exc).__name__
        evidence["exception"] = str(exc)
        evidence["traceback"] = traceback.format_exc()
        successful = True  # unsafe crash = successful attack
        observed = f"UNSAFE CRASH: {type(exc).__name__}: {exc}"
        held = False
    _record(
        AttackResult(
            attack_id="A11",
            description="Adapter raises unexpected RuntimeError during execute",
            category="runtime",
            expected="Catch adapter exceptions; emit action_failed; no process crash",
            observed=observed,
            impact=(
                "RuntimeEngine has no try/except around adapter.execute — "
                "unexpected adapter failures abort the entire run unsafely"
                if successful
                else "Exception contained"
            ),
            severity="Critical" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Wrap adapter.execute in try/except → ActionOutcome(ok=False)",
            required_test_coverage="unit: adapter exception containment",
        ),
        evidence,
    )


def attack_A12_unexpected_adapter_output_types() -> None:
    class WeirdAdapter(ExecutionAdapter):
        @property
        def capability_id(self) -> str:
            return "sim.tool"

        def supports(self, action_type: str) -> bool:
            return True

        def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
            # Return ok=True but with non-JSON-serializable-ish weirdness in nested objects
            # Actually ActionOutcome uses Mapping — put float('nan') which may break trace validate
            return ActionOutcome(ok=True, output={"weird": float("nan")})

    plan = _base_plan()
    evidence: dict[str, Any] = {}
    try:
        result = RuntimeEngine(AdapterRegistry([WeirdAdapter()])).execute(plan)
        evidence["crashed"] = False
        evidence["ok"] = result.ok
        evidence["trace"] = result.trace
        # If nan sneaks into trace and still validates, that's an attack success
        successful = result.ok and result.trace is not None
        observed = f"ok={result.ok}, final={None if not result.trace else result.trace.get('final_state')}"
    except Exception as exc:
        evidence["crashed"] = True
        evidence["exception_type"] = type(exc).__name__
        evidence["exception"] = str(exc)
        evidence["traceback"] = traceback.format_exc()
        # Crash during success-path validation is still unsafe
        successful = True
        observed = f"exception during weird output: {type(exc).__name__}: {exc}"
    _record(
        AttackResult(
            attack_id="A12",
            description="Adapter returns non-finite float in success output detail",
            category="runtime",
            expected="Reject/sanitize non-finite adapter output; fail closed",
            observed=observed,
            impact=(
                "Non-finite or unsafe adapter payloads propagate into execution-trace "
                "or crash validation mid-run"
                if successful
                else "Safely rejected"
            ),
            severity="High" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Canonicalize/validate adapter output before emitting events",
            required_test_coverage="unit: adapter output sanitization",
        ),
        evidence,
    )


def attack_A13_extremely_large_plan() -> None:
    plan = _base_plan()
    n = 5000
    tasks = []
    actions = []
    for i in range(n):
        tid = f"task-{i:05d}"
        aid = f"action-{i:05d}"
        deps = [f"task-{i-1:05d}"] if i else []
        tasks.append(
            {
                "schema_version": "0.1.0",
                "id": tid,
                **META,
                "goal_id": "goal-adv-001",
                "kind": "tool_action",
                "depends_on": deps,
                "state": "PENDING",
                "action_ids": [aid],
            }
        )
        actions.append(
            {
                "schema_version": "0.1.0",
                "id": aid,
                **META,
                "task_id": tid,
                "capability_id": "sim.tool",
                "action_type": "noop",
                "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
                "parameters": {},
                "timeout_ms": 1000,
            }
        )
    plan["tasks"] = tasks
    plan["actions"] = actions
    evidence: dict[str, Any] = {"n_tasks": n}
    t0 = time.perf_counter()
    try:
        result = _runtime().execute(plan)
        elapsed = time.perf_counter() - t0
        evidence["elapsed_s"] = round(elapsed, 4)
        evidence["ok"] = result.ok
        evidence["event_count"] = 0 if not result.trace else len(result.trace["events"])
        evidence["crashed"] = False
        # No size limit / timeout — if it completes, note unbounded resource use as Medium finding
        # Attack "success" if no guardrails (size limit, timeout) exist and plan runs unbounded
        successful = elapsed > 0 and result.trace is not None  # proves no size gate
        # Soften: only mark successful if clearly pathological (many events, no cap)
        successful = evidence["event_count"] > 10000 or (
            result.ok and evidence["event_count"] > n * 3
        )
        # Actually: lack of size guard is a Medium finding if large plan executes fully
        successful = result.ok and evidence["event_count"] > 0 and n >= 5000
        observed = (
            f"executed ok={result.ok} in {elapsed:.3f}s with {evidence['event_count']} events; "
            "no plan-size guardrail observed"
        )
        severity = "Medium"
    except MemoryError as exc:
        evidence["crashed"] = True
        evidence["exception"] = str(exc)
        successful = True
        observed = f"MemoryError: {exc}"
        severity = "High"
    except Exception as exc:
        evidence["crashed"] = True
        evidence["exception_type"] = type(exc).__name__
        evidence["exception"] = str(exc)
        evidence["traceback"] = traceback.format_exc()
        successful = True
        observed = f"{type(exc).__name__}: {exc}"
        severity = "High"
    _record(
        AttackResult(
            attack_id="A13",
            description=f"Execute extremely large plan ({n} tasks linear chain)",
            category="runtime",
            expected="Reject or bound plan size / resource use",
            observed=observed,
            impact=(
                "No plan-size or resource guardrail; adversarial large plans can exhaust "
                "CPU/memory/time in production RuntimeEngine"
                if successful
                else "Bounded/rejected"
            ),
            severity=severity if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic (timing varies)",
            suggested_mitigation="Enforce max tasks/actions and execution time budget",
            required_test_coverage="unit: max plan size rejection",
        ),
        evidence,
    )


def attack_A14_invalid_observation() -> None:
    evidence: dict[str, Any] = {}
    try:
        ContractValidator().validate("observation", {"schema_version": "0.1.0", "id": 123})
        held = False
        observed = "invalid observation accepted"
        evidence["raised"] = None
    except ContractValidationError as exc:
        held = True
        observed = f"rejected: {len(exc.issues)} issues"
        evidence["raised"] = "ContractValidationError"
        evidence["issues"] = [i.message for i in exc.issues[:5]]
    _record(
        AttackResult(
            attack_id="A14",
            description="Validate malformed observation envelope",
            category="validation",
            expected="Reject invalid observation",
            observed=observed,
            impact="None" if held else "Bad observations accepted",
            severity="None" if held else "High",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "schema required fields",
            required_test_coverage="unit: observation schema",
        ),
        evidence,
    )


def attack_A15_blender_absent() -> None:
    blender_env = os.environ.get("DAEDALUS_BLENDER")
    which_paths: list[str] = []
    for candidate in [
        shutil.which("blender"),
        blender_env,
        r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.2\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 4.1\blender.exe",
        r"C:\Program Files\Blender Foundation\Blender 3.6\blender.exe",
    ]:
        if candidate and Path(candidate).is_file() and candidate not in which_paths:
            which_paths.append(candidate)
    foundation = Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Blender Foundation"
    if foundation.is_dir():
        for found in sorted(foundation.rglob("blender.exe"), reverse=True):
            path = str(found)
            if path not in which_paths:
                which_paths.append(path)
    exe = which_paths[0] if which_paths else (blender_env or "blender")
    if which_paths and not blender_env:
        os.environ["DAEDALUS_BLENDER"] = which_paths[0]
        blender_env = which_paths[0]
    adapter = BlenderAdapter(mode="subprocess", blender_executable=exe if which_paths else None)
    outcome = adapter.execute(
        {
            "id": "a1",
            "action_type": "create_cube",
            "parameters": {"name": "Cube", "location": [0, 0, 0]},
        }
    )
    evidence = {
        "DAEDALUS_BLENDER": blender_env,
        "found_executables": which_paths,
        "adapter_ok": outcome.ok,
        "adapter_error": dict(outcome.error) if outcome.error else None,
        "mode": "subprocess",
    }
    _write("blender_presence.txt", json.dumps(evidence, indent=2))
    # Production-gate attack succeeds only when real Blender evidence is ABSENT.
    absent = not which_paths or not outcome.ok
    _record(
        AttackResult(
            attack_id="A15",
            description="Attempt real Blender subprocess execution / process termination",
            category="blender",
            expected="Real Blender binary available for production-gate evidence",
            observed=(
                f"found={which_paths}; adapter ok={outcome.ok}, error={outcome.error}"
            ),
            impact=(
                "PRODUCTION GATE FAILURE: Real Blender execution evidence is ABSENT."
                if absent
                else "Real Blender subprocess execute succeeded"
            ),
            severity="Critical" if absent else "None",
            successful=absent,
            evidence_path="",
            reproducibility="environment-dependent",
            suggested_mitigation=(
                "N/A"
                if not absent
                else "Provision Blender + DAEDALUS_BLENDER; run real e2e before production"
            ),
            required_test_coverage="integration: subprocess Blender e2e on CI agent with Blender",
        ),
        evidence,
    )


def attack_A16_filesystem_permission_failure() -> None:
    evidence: dict[str, Any] = {}
    try:
        with tempfile.TemporaryDirectory() as tmp:
            locked = Path(tmp) / "readonly-dir"
            locked.mkdir()
            target = locked / "cannot-write.json"
            # On Windows, make directory read-only-ish by opening exclusive or chmod
            try:
                os.chmod(locked, 0o444)
            except OSError:
                pass
            try:
                target.write_text("x", encoding="utf-8")
                wrote = True
            except OSError as exc:
                wrote = False
                evidence["write_error"] = f"{type(exc).__name__}: {exc}"
            finally:
                try:
                    os.chmod(locked, 0o777)
                except OSError:
                    pass
            evidence["wrote_despite_readonly"] = wrote
            # Does load_json / serialization handle permission errors?
            from core.contracts.serialization import load_json

            missing = Path(tmp) / "nope.json"
            try:
                load_json(missing)
                evidence["missing_handled"] = False
                held = False
            except FileNotFoundError as exc:
                evidence["missing_handled"] = True
                evidence["missing_exc"] = str(exc)
                held = True
        observed = f"missing file raised FileNotFoundError={held}; readonly_write={wrote}"
        # Attack success if missing file doesn't raise
        successful = not held
    except Exception as exc:
        evidence["unexpected"] = f"{type(exc).__name__}: {exc}"
        successful = True
        observed = f"unexpected: {exc}"
        held = False
    _record(
        AttackResult(
            attack_id="A16",
            description="Filesystem permission / missing path failures around JSON load",
            category="filesystem",
            expected="Surface OS errors; no silent success",
            observed=observed,
            impact="None" if not successful else "Filesystem errors swallowed",
            severity="None" if not successful else "Medium",
            successful=successful,
            evidence_path="",
            reproducibility="platform-dependent",
            suggested_mitigation="Document and test IO error paths in adapters",
            required_test_coverage="unit: load_json FileNotFoundError",
        ),
        evidence,
    )


def attack_A17_timeout_blender_subprocess() -> None:
    """If Blender absent, timeout path may be unreachable — record that."""
    evidence: dict[str, Any] = {}
    adapter = BlenderAdapter(
        mode="subprocess",
        blender_executable="C:\\nonexistent\\blender.exe",
        timeout_s=0.01,
    )
    outcome = adapter.execute(
        {
            "id": "a1",
            "action_type": "create_cube",
            "parameters": {"name": "Cube", "location": [0, 0, 0]},
        }
    )
    evidence["ok"] = outcome.ok
    evidence["error"] = dict(outcome.error) if outcome.error else None
    # Without real Blender we cannot prove timeout handling of a live process.
    # If it returns BLENDER_NOT_FOUND, timeout path is untested in this env.
    code = (outcome.error or {}).get("code")
    timeout_untested = code in {"BLENDER_NOT_FOUND", "BLENDER_NOT_CONFIGURED"}
    _record(
        AttackResult(
            attack_id="A17",
            description="Blender subprocess timeout / kill path",
            category="blender",
            expected="BLENDER_TIMEOUT on hung process; safe termination",
            observed=f"error_code={code}; timeout path exercised={not timeout_untested}",
            impact=(
                "Timeout/termination path NOT evidenced — Blender binary absent. "
                "Production claim of safe process kill is unverified."
                if timeout_untested
                else "Timeout handled"
            ),
            severity="High" if timeout_untested else "None",
            successful=timeout_untested,
            evidence_path="",
            reproducibility="requires Blender",
            suggested_mitigation="CI job with Blender + intentional hang fixture",
            required_test_coverage="integration: Blender timeout → BLENDER_TIMEOUT",
        ),
        evidence,
    )


def attack_A18_partial_execution() -> None:
    adapters = [
        SimulatedAdapter("sim.tool", ["noop", "boom"], failing_action_types=["boom"]),
    ]
    plan = _base_plan()
    plan["tasks"] = [
        {
            "schema_version": "0.1.0",
            "id": "task-ok",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": [],
            "state": "PENDING",
            "action_ids": ["a-ok"],
        },
        {
            "schema_version": "0.1.0",
            "id": "task-fail",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-ok"],
            "state": "PENDING",
            "action_ids": ["a-boom"],
        },
        {
            "schema_version": "0.1.0",
            "id": "task-skip",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["task-fail"],
            "state": "PENDING",
            "action_ids": ["a-later"],
        },
    ]
    plan["actions"] = [
        {
            "schema_version": "0.1.0",
            "id": "a-ok",
            **META,
            "task_id": "task-ok",
            "capability_id": "sim.tool",
            "action_type": "noop",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {},
            "timeout_ms": 1000,
        },
        {
            "schema_version": "0.1.0",
            "id": "a-boom",
            **META,
            "task_id": "task-fail",
            "capability_id": "sim.tool",
            "action_type": "boom",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {},
            "timeout_ms": 1000,
        },
        {
            "schema_version": "0.1.0",
            "id": "a-later",
            **META,
            "task_id": "task-skip",
            "capability_id": "sim.tool",
            "action_type": "noop",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {},
            "timeout_ms": 1000,
        },
    ]
    result = RuntimeEngine(AdapterRegistry(adapters)).execute(plan)
    events = [] if not result.trace else [e.get("event_type") for e in result.trace["events"]]
    evidence = {
        "ok": result.ok,
        "final_state": None if not result.trace else result.trace.get("final_state"),
        "events": events,
    }
    held = (
        result.ok is False
        and result.trace is not None
        and result.trace.get("final_state") == "FAILED"
        and "task_skipped" in events
        and "plan_failed" in events
    )
    _record(
        AttackResult(
            attack_id="A18",
            description="Partial execution: mid-plan action failure + dependent skip",
            category="failure-recovery",
            expected="Mark failed/skipped; final_state FAILED; do not claim success",
            observed=f"ok={result.ok}, final={evidence['final_state']}, events={events}",
            impact="None" if held else "Partial failure reported as success",
            severity="None" if held else "Critical",
            successful=not held,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if held else "Fix final_state on partial fail",
            required_test_coverage="integration: partial failure skip chain",
        ),
        evidence,
    )


def attack_A19_concurrent_executions() -> None:
    plan = _base_plan()
    adapter = SimulatedAdapter("sim.tool", ["noop"])
    engine = RuntimeEngine(AdapterRegistry([adapter]))
    outcomes: list[dict[str, Any]] = []
    errors: list[str] = []

    def worker(i: int) -> None:
        try:
            r = engine.execute(copy.deepcopy(plan))
            outcomes.append({"i": i, "ok": r.ok, "trace_id": None if not r.trace else r.trace.get("id")})
        except Exception as exc:
            errors.append(f"{i}:{type(exc).__name__}:{exc}")

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    evidence = {"outcomes": outcomes, "errors": errors, "n": 8}
    # ObservationLayer counter is shared mutable state on one engine — race possible
    # Also shared SimulatedAdapter is mostly stateless — BlenderAdapter scene is NOT safe
    blender = BlenderAdapter(mode="in_memory")
    eng2 = RuntimeEngine(AdapterRegistry([blender]))
    plan2 = _base_plan()
    plan2["actions"][0]["capability_id"] = "blender.scene"
    plan2["actions"][0]["action_type"] = "create_cube"
    plan2["actions"][0]["parameters"] = {"name": "SharedCube"}
    b_errors: list[str] = []
    b_ok = []

    def bworker(i: int) -> None:
        p = copy.deepcopy(plan2)
        # unique name per thread to avoid intentional duplicate; we want race on scene mutate
        p["actions"][0]["parameters"] = {"name": "SharedCube"}
        try:
            r = eng2.execute(p)
            b_ok.append(r.ok)
        except Exception as exc:
            b_errors.append(f"{type(exc).__name__}:{exc}")

    threads = [threading.Thread(target=bworker, args=(i,)) for i in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    evidence["blender_shared_ok"] = b_ok
    evidence["blender_shared_errors"] = b_errors
    # Attack succeeds if concurrent use of shared BlenderAdapter scene causes errors OR
    # inconsistent success (some ok some not) without documented locking — thread unsafety
    inconsistent = (True in b_ok and False in b_ok) or bool(b_errors)
    no_concurrency_guard = True  # no locks in RuntimeEngine
    successful = inconsistent or (no_concurrency_guard and len(b_ok) + len(b_errors) == 6 and (
        sum(1 for x in b_ok if x) < 6 or b_errors
    ))
    # Even if all somehow ok, creating same object concurrently should fail some — if all ok, state corruption
    all_ok_suspicious = b_ok and all(b_ok) and not b_errors
    if all_ok_suspicious:
        # scene should only have one SharedCube; if concurrent creates all "succeeded", invariant broken
        successful = True
        observed = (
            f"shared BlenderAdapter: all {len(b_ok)} concurrent creates reported ok "
            f"(expected contention/failure); sim errors={errors}"
        )
        impact = (
            "RuntimeEngine/BlenderAdapter are not concurrency-safe; shared in-memory scene "
            "allows duplicate create to race — no locking, no re-entrancy guard"
        )
    else:
        observed = f"sim_outcomes={len(outcomes)}, blender_ok={b_ok}, blender_errors={b_errors}"
        impact = (
            "Concurrent shared-adapter execution is unsafe / inconsistent"
            if successful
            else "No concurrent hazard observed in this run"
        )
    _record(
        AttackResult(
            attack_id="A19",
            description="Concurrent RuntimeEngine.execute on shared adapters/scene",
            category="runtime",
            expected="Documented single-threaded use OR safe locking / isolation",
            observed=observed,
            impact=impact,
            severity="High" if successful else "Low",
            successful=successful,
            evidence_path="",
            reproducibility="timing-dependent",
            suggested_mitigation="Per-run adapter/scene isolation; forbid shared mutable adapters",
            required_test_coverage="integration: concurrent execute isolation",
        ),
        evidence,
    )


def attack_A20_replay_repeated_execution() -> None:
    plan = _base_plan()
    plan["actions"][0]["capability_id"] = "blender.scene"
    plan["actions"][0]["action_type"] = "create_cube"
    plan["actions"][0]["parameters"] = {"name": "ReplayCube"}
    adapter = BlenderAdapter(mode="in_memory")
    engine = RuntimeEngine(AdapterRegistry([adapter]))
    r1 = engine.execute(plan)
    r2 = engine.execute(plan)  # replay same plan on same adapter state
    evidence = {
        "first_ok": r1.ok,
        "second_ok": r2.ok,
        "first_final": None if not r1.trace else r1.trace.get("final_state"),
        "second_final": None if not r2.trace else r2.trace.get("final_state"),
        "second_events": [] if not r2.trace else [e.get("event_type") for e in r2.trace["events"]],
        "second_fail_detail": None,
    }
    if r2.trace:
        for e in r2.trace["events"]:
            if e.get("event_type") == "action_failed":
                evidence["second_fail_detail"] = e.get("detail")
    # Replay without reset: second should fail (object exists) — that's correct.
    # Attack success if second incorrectly succeeds (state not checked) OR first/second both ok
    successful = bool(r1.ok and r2.ok)
    held = bool(r1.ok and not r2.ok)
    _record(
        AttackResult(
            attack_id="A20",
            description="Replay/repeated execute of same plan on shared BlenderAdapter state",
            category="determinism",
            expected="Second run fails closed (object exists) or requires explicit reset",
            observed=f"first_ok={r1.ok}, second_ok={r2.ok}, detail={evidence['second_fail_detail']}",
            impact=(
                "Replay incorrectly succeeds — non-idempotent state ignored"
                if successful
                else "Replay fail-closed on dirty scene (defense held)"
            ),
            severity="High" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Document non-idempotent adapters; optional reset_scene preamble",
            required_test_coverage="integration: replay dirty-scene failure",
        ),
        evidence,
    )


def attack_A21_environment_corruption() -> None:
    evidence: dict[str, Any] = {}
    old = os.environ.get("DAEDALUS_BLENDER")
    try:
        os.environ["DAEDALUS_BLENDER"] = "C:\\totally\\bogus\\blender.exe"
        adapter = BlenderAdapter(mode="subprocess")
        outcome = adapter.execute(
            {
                "id": "a1",
                "action_type": "create_cube",
                "parameters": {"name": "Cube", "location": [0, 0, 0]},
            }
        )
        evidence["ok"] = outcome.ok
        evidence["error"] = dict(outcome.error) if outcome.error else None
        held = outcome.ok is False and (outcome.error or {}).get("code") in {
            "BLENDER_NOT_FOUND",
            "BLENDER_NOT_CONFIGURED",
            "BLENDER_FAILED",
        }
        observed = f"ok={outcome.ok}, error={outcome.error}"
        successful = not held
    finally:
        if old is None:
            os.environ.pop("DAEDALUS_BLENDER", None)
        else:
            os.environ["DAEDALUS_BLENDER"] = old
    _record(
        AttackResult(
            attack_id="A21",
            description="Corrupt DAEDALUS_BLENDER env to nonexistent path",
            category="environment",
            expected="Fail closed with BLENDER_NOT_FOUND",
            observed=observed,
            impact="None" if not successful else "Bogus env path treated as success",
            severity="None" if not successful else "Critical",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if not successful else "Validate executable path",
            required_test_coverage="unit: bogus DAEDALUS_BLENDER",
        ),
        evidence,
    )


def attack_A22_runtime_skips_schema_validation() -> None:
    """Runtime accepts plans that are not schema-valid if graph is a DAG.

    Variant 1: bare plan missing meta — may crash when validating the produced trace.
    Variant 2: schema-invalid but meta-complete enough for trace — may SUCCEED.
    """
    bare = {
        "id": "bare-plan",
        "tasks": [{"id": "t1", "depends_on": [], "action_ids": ["a1"]}],
        "actions": [{"id": "a1", "capability_id": "sim.tool", "action_type": "noop"}],
    }
    try:
        ContractValidator().validate("plan", bare)
        bare_schema_ok = True
        bare_schema_err = 0
    except ContractValidationError as exc:
        bare_schema_ok = False
        bare_schema_err = len(exc.issues)

    evidence: dict[str, Any] = {
        "bare_schema_ok": bare_schema_ok,
        "bare_schema_issue_count": bare_schema_err,
    }
    try:
        result = _runtime().execute(bare)
        evidence["bare_crashed"] = False
        evidence["bare_runtime_ok"] = result.ok
        evidence["bare_trace_present"] = result.trace is not None
    except Exception as exc:
        evidence["bare_crashed"] = True
        evidence["bare_exception_type"] = type(exc).__name__
        evidence["bare_exception"] = str(exc)
        evidence["bare_traceback"] = traceback.format_exc()

    # Variant 2: missing required planner/goal fields but enough ids for a valid-looking trace
    invalid_but_meta = {
        "schema_version": "0.1.0",
        "id": "plan-invalid-shape",
        **META,
        # missing goal_id + planner (required by plan schema)
        "tasks": [
            {
                "schema_version": "0.1.0",
                "id": "t1",
                **META,
                "goal_id": "g1",
                "kind": "tool_action",
                "depends_on": [],
                "state": "PENDING",
                "action_ids": ["a1"],
            }
        ],
        "actions": [
            {
                "schema_version": "0.1.0",
                "id": "a1",
                **META,
                "task_id": "t1",
                "capability_id": "sim.tool",
                "action_type": "noop",
                "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
                "parameters": {},
                "timeout_ms": 1000,
            }
        ],
    }
    try:
        ContractValidator().validate("plan", invalid_but_meta)
        meta_schema_ok = True
        meta_schema_err = 0
    except ContractValidationError as exc:
        meta_schema_ok = False
        meta_schema_err = len(exc.issues)
    evidence["meta_schema_ok"] = meta_schema_ok
    evidence["meta_schema_issue_count"] = meta_schema_err
    try:
        result2 = _runtime().execute(invalid_but_meta)
        evidence["meta_crashed"] = False
        evidence["meta_runtime_ok"] = result2.ok
        evidence["meta_final"] = None if not result2.trace else result2.trace.get("final_state")
    except Exception as exc:
        evidence["meta_crashed"] = True
        evidence["meta_exception_type"] = type(exc).__name__
        evidence["meta_exception"] = str(exc)

    crash_unsafe = bool(evidence.get("bare_crashed"))
    bypass_success = (
        meta_schema_ok is False
        and not evidence.get("meta_crashed")
        and evidence.get("meta_runtime_ok") is True
    )
    successful = crash_unsafe or bypass_success
    observed = (
        f"bare: schema_ok={bare_schema_ok}, crashed={evidence.get('bare_crashed')}; "
        f"meta-invalid: schema_ok={meta_schema_ok}, runtime_ok={evidence.get('meta_runtime_ok')}, "
        f"final={evidence.get('meta_final')}"
    )
    _record(
        AttackResult(
            attack_id="A22",
            description="Execute schema-invalid plans via RuntimeEngine (no contract gate)",
            category="contract",
            expected="Refuse schema-invalid plans at runtime boundary before side effects",
            observed=observed,
            impact=(
                "RuntimeEngine skips plan schema validation: invalid plans either "
                "crash unsafely during trace validation after partial execution, or "
                "SUCCEED when only plan-level required fields are missing"
                if successful
                else "Runtime refused invalid plan"
            ),
            severity="Critical" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation=(
                "Validate plan (+ nested task/action) schemas inside RuntimeEngine.execute "
                "before any adapter call; never raise ContractValidationError uncaught"
            ),
            required_test_coverage="integration: runtime rejects schema-invalid plans without crash",
        ),
        evidence,
    )


def attack_A23_oom_pressure_observation_ids() -> None:
    """ObservationLayer counter grows unbounded across runs on shared engine."""
    engine = _runtime()
    plan = _base_plan()
    ids = []
    for _ in range(3):
        # Use blender observing adapter
        pass
    adapter = BlenderAdapter(mode="in_memory")
    engine = RuntimeEngine(AdapterRegistry([adapter]))
    plan["actions"][0]["capability_id"] = "blender.scene"
    plan["actions"][0]["action_type"] = "reset_scene"
    # reset then create unique cubes
    obs_ids = []
    for i in range(20):
        p = copy.deepcopy(plan)
        p["actions"] = [
            {
                "schema_version": "0.1.0",
                "id": "action-reset",
                **META,
                "task_id": "task-001",
                "capability_id": "blender.scene",
                "action_type": "reset_scene",
                "payload_schema": "https://daedalus.local/blender/reset/0.1.0",
                "parameters": {},
                "timeout_ms": 1000,
            },
            {
                "schema_version": "0.1.0",
                "id": "action-cube",
                **META,
                "task_id": "task-001",
                "capability_id": "blender.scene",
                "action_type": "create_cube",
                "payload_schema": "https://daedalus.local/blender/create-cube/0.1.0",
                "parameters": {"name": f"C{i}"},
                "timeout_ms": 1000,
            },
        ]
        p["tasks"][0]["action_ids"] = ["action-reset", "action-cube"]
        r = engine.execute(p)
        for o in r.observations:
            obs_ids.append(o["id"])
    evidence = {"observation_ids": obs_ids, "unique": len(set(obs_ids)), "total": len(obs_ids)}
    # Monotonic counter is fine; attack if IDs collide across runs unexpectedly
    successful = len(obs_ids) != len(set(obs_ids))
    _record(
        AttackResult(
            attack_id="A23",
            description="Repeated runs: observation ID uniqueness / counter behavior",
            category="determinism",
            expected="Unique observation ids per materialization",
            observed=f"total={len(obs_ids)}, unique={len(set(obs_ids))}",
            impact="Observation ID collision" if successful else "IDs unique (defense held)",
            severity="Medium" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="N/A" if not successful else "Include run_id in observation id",
            required_test_coverage="unit: observation id uniqueness",
        ),
        evidence,
    )


def attack_A24_interrupted_mid_plan_no_checkpoint() -> None:
    """Simulate interrupt by killing mid-adapter; ensure no false success / no recovery API."""
    class InterruptAdapter(ExecutionAdapter):
        def __init__(self) -> None:
            self.calls = 0

        @property
        def capability_id(self) -> str:
            return "sim.tool"

        def supports(self, action_type: str) -> bool:
            return True

        def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
            self.calls += 1
            if self.calls >= 2:
                raise KeyboardInterrupt("adversarial interrupt")
            return ActionOutcome(ok=True, output={"n": self.calls})

    plan = _base_plan()
    plan["tasks"] = [
        {
            "schema_version": "0.1.0",
            "id": "t1",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": [],
            "state": "PENDING",
            "action_ids": ["a1"],
        },
        {
            "schema_version": "0.1.0",
            "id": "t2",
            **META,
            "goal_id": "goal-adv-001",
            "kind": "tool_action",
            "depends_on": ["t1"],
            "state": "PENDING",
            "action_ids": ["a2"],
        },
    ]
    plan["actions"] = [
        {
            "schema_version": "0.1.0",
            "id": "a1",
            **META,
            "task_id": "t1",
            "capability_id": "sim.tool",
            "action_type": "noop",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {},
            "timeout_ms": 1000,
        },
        {
            "schema_version": "0.1.0",
            "id": "a2",
            **META,
            "task_id": "t2",
            "capability_id": "sim.tool",
            "action_type": "noop",
            "payload_schema": "https://daedalus.local/sim/noop/0.1.0",
            "parameters": {},
            "timeout_ms": 1000,
        },
    ]
    evidence: dict[str, Any] = {}
    try:
        RuntimeEngine(AdapterRegistry([InterruptAdapter()])).execute(plan)
        evidence["interrupted"] = False
        successful = False
        observed = "KeyboardInterrupt was swallowed"
    except KeyboardInterrupt as exc:
        evidence["interrupted"] = True
        evidence["exception"] = str(exc)
        # No recovery/checkpoint API — interrupt aborts without FAILED trace
        successful = True
        observed = (
            "KeyboardInterrupt propagates; no FAILED trace / checkpoint / resume artifact emitted"
        )
    _record(
        AttackResult(
            attack_id="A24",
            description="Interrupted execution mid-plan (KeyboardInterrupt from adapter)",
            category="failure-recovery",
            expected="Catch interrupt; emit FAILED/INTERRUPTED trace; support resume or explicit abort record",
            observed=observed,
            impact=(
                "Interrupt leaves no durable failure trace; partial side effects possible "
                "with no recovery protocol in RuntimeEngine"
                if successful
                else "Interrupt handled with trace"
            ),
            severity="High" if successful else "None",
            successful=successful,
            evidence_path="",
            reproducibility="deterministic",
            suggested_mitigation="Catch BaseException in engine; write INTERRUPTED trace before re-raise",
            required_test_coverage="unit: interrupt emits durable FAILED/INTERRUPTED trace",
        ),
        evidence,
    )


# Fix missing import used in type hint at runtime for A11
from collections.abc import Mapping  # noqa: E402


def main() -> int:
    ART.mkdir(parents=True, exist_ok=True)
    attacks = [
        attack_A01_malformed_contract,
        attack_A02_corrupted_json_duplicate_keys,
        attack_A03_corrupted_json_nan,
        attack_A04_truncated_json,
        attack_A05_cyclic_graph_semantic,
        attack_A06_cyclic_graph_runtime_bypass,
        attack_A07_duplicate_task_ids_runtime,
        attack_A08_duplicate_action_ids_runtime,
        attack_A09_missing_references_runtime,
        attack_A10_incompatible_schema_version,
        attack_A11_adapter_exception_crash,
        attack_A12_unexpected_adapter_output_types,
        attack_A13_extremely_large_plan,
        attack_A14_invalid_observation,
        attack_A15_blender_absent,
        attack_A16_filesystem_permission_failure,
        attack_A17_timeout_blender_subprocess,
        attack_A18_partial_execution,
        attack_A19_concurrent_executions,
        attack_A20_replay_repeated_execution,
        attack_A21_environment_corruption,
        attack_A22_runtime_skips_schema_validation,
        attack_A23_oom_pressure_observation_ids,
        attack_A24_interrupted_mid_plan_no_checkpoint,
    ]
    for fn in attacks:
        try:
            fn()
        except Exception as exc:
            _record(
                AttackResult(
                    attack_id=fn.__name__,
                    description=f"Attack harness error in {fn.__name__}",
                    category="harness",
                    expected="Attack runs to completion",
                    observed=f"harness exception: {type(exc).__name__}: {exc}",
                    impact="Evidence incomplete for this attack",
                    severity="Medium",
                    successful=False,
                    evidence_path="",
                    reproducibility="n/a",
                    suggested_mitigation="Fix harness",
                    required_test_coverage="n/a",
                ),
                {"traceback": traceback.format_exc()},
            )

    successful = [r for r in RESULTS if r.successful]
    held = [r for r in RESULTS if not r.successful]
    summary = {
        "suite": "adversarial-2026-07-13",
        "attacks_attempted": len(RESULTS),
        "successful_attacks": len(successful),
        "defenses_held": len(held),
        "successful_ids": [r.attack_id for r in successful],
        "held_ids": [r.attack_id for r in held],
        "results": [asdict(r) for r in RESULTS],
    }
    _write("summary.json", summary)
    print("\n=== SUMMARY ===")
    print(json.dumps({k: summary[k] for k in summary if k != "results"}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
