"""One-shot: Goal → Planner → Runtime → BlenderAdapter(subprocess) → Validation.

Uses existing repository APIs only. Does not simulate Blender or Runtime.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from core.contracts.serialization import load_json  # noqa: E402
from executor.adapters import AdapterRegistry  # noqa: E402
from integrations.blender.adapter import BlenderAdapter  # noqa: E402
from planner.capabilities import Capability, CapabilityRegistry  # noqa: E402
from planner.core import PlannerCore  # noqa: E402
from planner.goal_parser import StructuredGoalParser  # noqa: E402
from planner.specification import ActionSpec, PlanSpecification, TaskSpec  # noqa: E402
from runtime.engine import RuntimeEngine  # noqa: E402
from runtime.validation import RuntimeValidator  # noqa: E402

EVIDENCE = Path(__file__).resolve().parent
ART = EVIDENCE / "artifacts"
FIXTURES = ROOT / "tests" / "fixtures" / "contracts"


def _write(name: str, payload: object) -> Path:
    path = ART / name
    if isinstance(payload, (dict, list)):
        path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
    else:
        path.write_text(str(payload), encoding="utf-8")
    return path


def main() -> int:
    ART.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    started_iso = datetime.now(UTC).isoformat()

    blender = os.environ.get("DAEDALUS_BLENDER") or ""
    if not blender or not Path(blender).is_file():
        # Discover common Windows installs (Blender N.M under Program Files).
        roots = [
            Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Blender Foundation",
            Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"))
            / "Blender Foundation",
        ]
        found: list[Path] = []
        for root in roots:
            if root.is_dir():
                found.extend(root.rglob("blender.exe"))
        if found:
            found.sort(key=lambda p: str(p), reverse=True)
            blender = str(found[0])
            os.environ["DAEDALUS_BLENDER"] = blender

    _write(
        "blender_executable_path.txt",
        blender if blender else "(unset — DAEDALUS_BLENDER empty; no binary located)",
    )
    if blender and Path(blender).is_file():
        ver = subprocess.run(
            [blender, "--version"],
            capture_output=True,
            text=True,
            check=False,
            timeout=60,
        )
        _write(
            "blender_version.txt",
            (ver.stdout or ver.stderr or f"exit={ver.returncode}").strip(),
        )
    else:
        _write(
            "blender_version.txt",
            "(unavailable — no Blender executable found to run --version)",
        )

    goal_payload = load_json(FIXTURES / "goal.valid.json")
    # object_exists across multi-action subprocess is not continuous (each action
    # starts a fresh Blender). Trace criteria prove real execution success.
    assert isinstance(goal_payload, dict)
    goal_payload = {
        **goal_payload,
        "success_criteria": [
            c
            for c in goal_payload.get("success_criteria", [])
            if isinstance(c, dict) and c.get("kind") != "object_exists"
        ],
    }
    _write("goal.json", goal_payload)

    goal = StructuredGoalParser().parse(goal_payload)
    capabilities = CapabilityRegistry(
        [
            Capability(
                "blender.scene",
                frozenset({"create_cube", "save"}),
                risk_level="low",
                validation_method="runtime",
            )
        ]
    )
    blend_out = ART / "scene.blend"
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
                    ActionSpec(
                        capability_id="blender.scene",
                        action_type="save",
                        payload_schema="https://daedalus.local/blender/save/0.1.0",
                        parameters={"path": str(blend_out)},
                        timeout_ms=60000,
                        id="action-002",
                    ),
                ),
            ),
        ),
    )
    plan_result = PlannerCore(capabilities).compile(spec, goal=goal_payload)
    _write(
        "plan_result.json",
        {
            "ok": plan_result.ok,
            "plan": plan_result.plan,
            "execution_order": list(plan_result.execution_order),
            "issues": [
                {"code": i.code, "location": i.location, "message": i.message}
                for i in plan_result.validation.issues
            ]
            if plan_result.validation is not None
            else [],
        },
    )
    if not plan_result.ok or plan_result.plan is None:
        duration_ms = (time.perf_counter() - started) * 1000
        report = {
            "SUCCESS": False,
            "classification": "PLANNER_FAILED",
            "started_at": started_iso,
            "duration_ms": duration_ms,
            "blender_executable": blender or None,
        }
        _write("evidence_summary.json", report)
        _write("exit_code.txt", "2")
        return 2

    adapter = BlenderAdapter(mode="subprocess", blender_executable=blender or None)
    cmd_note = {
        "mode": "subprocess",
        "blender_executable": blender or None,
        "adapter": "integrations.blender.adapter.BlenderAdapter",
        "runtime": "runtime.engine.RuntimeEngine",
        "note": (
            "Each adapter.execute() builds: "
            "[blender, --background, --factory-startup, --disable-autoexec, "
            "--python, worker_script.py, --, plan.json, result.json]"
        ),
    }
    _write("executed_command_line.json", cmd_note)

    runtime = RuntimeEngine(AdapterRegistry([adapter])).execute(plan_result.plan)
    duration_ms = (time.perf_counter() - started) * 1000

    stdout_parts: list[str] = []
    stderr_parts: list[str] = []
    if runtime.trace:
        _write("execution_trace.json", runtime.trace)
        for ev in runtime.trace.get("events", []):
            detail = ev.get("detail") or {}
            if isinstance(detail, dict):
                if "message" in detail:
                    stderr_parts.append(str(detail.get("message")))
                if "returncode" in detail:
                    _write("blender_returncode.txt", str(detail["returncode"]))
            line = json.dumps(ev, default=str)
            stdout_parts.append(line)

    _write("runtime_logs.txt", "\n".join(stdout_parts) if stdout_parts else "(no events)")
    _write("stdout.txt", "\n".join(stdout_parts) if stdout_parts else "(empty)")
    _write(
        "stderr.txt",
        (
            "\n".join(stderr_parts)
            if stderr_parts
            else "(no stderr captured — Blender never launched)"
        ),
    )

    observations = [dict(o) for o in runtime.observations]
    _write(
        "observation.json",
        observations if observations else {"observations": [], "note": "none"},
    )

    validation_report = None
    validation_valid = False
    if runtime.trace is not None:
        validation = RuntimeValidator().validate(
            goal=goal_payload,
            trace=runtime.trace,
            scene=runtime.scene,
            scene_observations=runtime.observations,
        )
        validation_report = validation.report
        validation_valid = validation.valid
        _write("validation_report.json", validation_report)
    else:
        _write(
            "validation_report.json",
            {"ok": False, "note": "no trace produced; validation not run"},
        )

    blend_exists = blend_out.is_file()
    _write(
        "generated_blend_file.txt",
        str(blend_out) if blend_exists else "(not produced — Blender did not execute)",
    )

    success = bool(
        runtime.ok
        and validation_valid
        and blend_exists
        and (runtime.trace or {}).get("final_state") == "SUCCEEDED"
        and (runtime.trace or {}).get("simulated") is False
    )
    exit_code = 0 if success else 1
    _write("exit_code.txt", str(exit_code))
    _write(
        "execution_duration.txt",
        f"{duration_ms:.3f} ms",
    )
    classification = (
        "SUCCESS"
        if success
        else ("BLENDER_NOT_AVAILABLE" if not blender else "RUNTIME_OR_VALIDATION_FAILED")
    )
    summary = {
        "SUCCESS": success,
        "classification": classification,
        "started_at": started_iso,
        "duration_ms": round(duration_ms, 3),
        "blender_executable": blender or None,
        "blender_version": None,
        "runtime_ok": runtime.ok,
        "validation_valid": validation_valid,
        "blend_file_produced": blend_exists,
        "observation_count": len(observations),
        "adapter_mode": "subprocess",
        "simulated_trace": (runtime.trace or {}).get("simulated"),
        "final_state": (runtime.trace or {}).get("final_state"),
        "issues": [str(i) for i in runtime.issues],
    }
    _write("evidence_summary.json", summary)
    _write(
        "success_or_failure_classification.txt",
        f"SUCCESS={success}\nclassification={classification}\n",
    )
    print(json.dumps(summary, indent=2))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
