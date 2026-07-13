"""Blender ExecutionAdapter — process boundary; default mode needs no Blender install.

Modes:
- ``in_memory`` (default): deterministic scene model for tests and CI (ADR-0016).
- ``subprocess``: invoke configured Blender executable per ADR-0002; requires
  ``blender_executable`` and raises if unavailable.

Subprocess mode keeps a session ``.blend`` so multi-action GoalExecution runs
accumulate geometry across RuntimeEngine dispatches (Phase 5.1).

Core packages never import this module.
"""

from __future__ import annotations

import atexit
import json
import os
import shutil
import subprocess
import tempfile
from collections.abc import Mapping
from pathlib import Path
from types import MappingProxyType
from typing import Any, Literal

from executor.adapters import ActionOutcome, ExecutionAdapter
from integrations.blender.scene import InMemoryBlenderScene
from integrations.blender.translator import SceneTranslator
from runtime.observation import SceneState

Mode = Literal["in_memory", "subprocess"]


class BlenderAdapter(ExecutionAdapter):
    """Blender capability adapter (capability_id=blender.scene)."""

    CAPABILITY_ID = "blender.scene"
    ADAPTER_VERSION = "0.1.0"
    SUPPORTED = frozenset(
        {
            "reset_scene",
            "create_cube",
            "set_transform",
            "carve_opening",
            "create_street",
            "create_housing_complex",
            "assign_material",
            "create_door_assembly",
            "create_window_assembly",
            "create_stair_flight",
            "create_rect_wall_shell",
            "create_wall_partition",
            "save",
            "validate",
        }
    )

    def __init__(
        self,
        *,
        mode: Mode = "in_memory",
        blender_executable: str | None = None,
        timeout_s: float = 120.0,
        session_dir: str | Path | None = None,
    ) -> None:
        self._mode = mode
        self._executable = blender_executable or os.environ.get("DAEDALUS_BLENDER")
        self._timeout_s = timeout_s
        self._scene = InMemoryBlenderScene()
        self._translator = SceneTranslator()
        self._session_dir: Path | None = None
        self._session_blend: Path | None = None
        self._owns_session_dir = False
        if session_dir is not None:
            self._session_dir = Path(session_dir)
            self._session_dir.mkdir(parents=True, exist_ok=True)
            self._session_blend = self._session_dir / "session.blend"

    @property
    def capability_id(self) -> str:
        return self.CAPABILITY_ID

    @property
    def is_simulated(self) -> bool:
        """True for in-memory mode (no external Blender process)."""
        return self._mode == "in_memory"

    @property
    def session_blend(self) -> Path | None:
        return self._session_blend

    def supports(self, action_type: str) -> bool:
        return action_type in self.SUPPORTED

    def observe_scene(self) -> SceneState:
        return self._scene.state

    def close(self) -> None:
        """Remove owned temporary session directory, if any."""
        if self._owns_session_dir and self._session_dir is not None:
            shutil.rmtree(self._session_dir, ignore_errors=True)
            self._session_dir = None
            self._session_blend = None
            self._owns_session_dir = False

    def execute(self, action: Mapping[str, Any]) -> ActionOutcome:
        action_type = str(action.get("action_type", ""))
        if not self.supports(action_type):
            return ActionOutcome(
                ok=False,
                error={
                    "code": "UNSUPPORTED_ACTION",
                    "message": f"Blender adapter does not support {action_type!r}",
                },
            )
        try:
            op = self._translator.translate_action(action)
        except ValueError as exc:
            return ActionOutcome(
                ok=False,
                error={"code": "TRANSLATION_ERROR", "message": str(exc)},
            )

        if self._mode == "in_memory":
            return self._execute_in_memory(op)

        return self._execute_subprocess(op)

    def _ensure_session(self) -> Path:
        if self._session_blend is not None:
            return self._session_blend
        self._session_dir = Path(tempfile.mkdtemp(prefix="daedalus-blender-session-"))
        self._session_blend = self._session_dir / "session.blend"
        self._owns_session_dir = True
        atexit.register(self.close)
        return self._session_blend

    def _execute_in_memory(self, op: Mapping[str, Any]) -> ActionOutcome:
        name = op["op"]
        params = op.get("parameters", {})
        try:
            if name == "reset_scene":
                self._scene.reset()
            elif name == "create_cube":
                cube_name = str(params.get("name", "Cube"))
                location = _location(params.get("location", [0.0, 0.0, 0.0]))
                self._scene.create_cube(name=cube_name, location=location)
            elif name == "set_transform":
                target = str(params.get("name", ""))
                loc: tuple[float, float, float] | None = None
                if "location" in params:
                    loc = _location(params["location"])
                self._scene.set_transform(name=target, location=loc)
            elif name == "carve_opening":
                self._scene.carve_opening(
                    target=str(params.get("target", "")),
                    opening_id=str(params.get("opening_id", "Opening")),
                )
            elif name == "create_street":
                street_name = str(params.get("name", "Street"))
                location = _location(params.get("location", [0.0, 0.0, 0.05]))
                self._scene.create_street(name=street_name, location=location)
            elif name == "create_housing_complex":
                counts = self._scene.create_housing_complex(
                    units=int(params.get("units", 0)),
                    cols=int(params.get("cols", 1)),
                    rows=int(params.get("rows", 1)),
                    floors=int(params.get("floors", 1)),
                )
                return ActionOutcome(
                    ok=True,
                    output=MappingProxyType(
                        {
                            "mode": "in_memory",
                            "op": name,
                            "action_id": op.get("action_id"),
                            "scene": self._scene.validate(),
                            "counts": counts,
                        }
                    ),
                )
            elif name == "assign_material":
                self._scene.assign_material(
                    target=str(params.get("target", "")),
                    material=str(params.get("material", "Material")),
                )
            elif name == "create_door_assembly":
                self._scene.create_door_assembly(
                    name=str(params.get("name", "Door")),
                    glazed=bool(params.get("glazed", True)),
                )
            elif name == "create_window_assembly":
                self._scene.create_window_assembly(
                    name=str(params.get("name", "Window")),
                    mullion=bool(params.get("mullion", False)),
                )
            elif name == "create_stair_flight":
                self._scene.create_stair_flight(
                    name=str(params.get("name", "Stair")),
                    riser_count=int(params.get("riser_count", 16)),
                    with_handrail=bool(params.get("with_handrail", False)),
                    with_stringers=bool(params.get("with_stringers", False)),
                    with_landing=bool(params.get("with_landing", True)),
                )
            elif name == "create_rect_wall_shell":
                self._scene.create_rect_wall_shell(
                    name=str(params.get("name", "WallShell")),
                    location=_location(
                        [
                            0.5 * (float(params.get("x0", -1)) + float(params.get("x1", 1))),
                            0.5 * (float(params.get("y0", -1)) + float(params.get("y1", 1))),
                            0.5 * (float(params.get("z0", 0)) + float(params.get("z1", 3))),
                        ]
                    ),
                )
            elif name == "create_wall_partition":
                self._scene.create_wall_partition(
                    name=str(params.get("name", "Partition")),
                    location=_location(
                        [
                            0.5 * (float(params.get("x0", 0)) + float(params.get("x1", 0))),
                            0.5 * (float(params.get("y0", 0)) + float(params.get("y1", 0))),
                            0.5 * (float(params.get("z0", 0)) + float(params.get("z1", 3))),
                        ]
                    ),
                )
            elif name == "save":
                self._scene.save()
            elif name == "validate":
                pass
            else:
                return ActionOutcome(
                    ok=False,
                    error={"code": "UNSUPPORTED_OP", "message": name},
                )
        except (ValueError, KeyError) as exc:
            return ActionOutcome(
                ok=False,
                error={"code": "SCENE_ERROR", "message": str(exc)},
            )

        return ActionOutcome(
            ok=True,
            output=MappingProxyType(
                {
                    "mode": "in_memory",
                    "op": name,
                    "action_id": op.get("action_id"),
                    "scene": self._scene.validate(),
                }
            ),
        )

    def _execute_subprocess(self, op: Mapping[str, Any]) -> ActionOutcome:
        if not self._executable:
            return ActionOutcome(
                ok=False,
                error={
                    "code": "BLENDER_NOT_CONFIGURED",
                    "message": (
                        "subprocess mode requires blender_executable or "
                        "DAEDALUS_BLENDER environment variable"
                    ),
                },
            )
        executable = Path(self._executable)
        if not executable.is_file():
            return ActionOutcome(
                ok=False,
                error={
                    "code": "BLENDER_NOT_FOUND",
                    "message": f"Blender executable not found: {executable}",
                },
            )

        session_blend = self._ensure_session()
        with tempfile.TemporaryDirectory(prefix="daedalus-blender-") as tmp:
            work = Path(tmp)
            plan_path = work / "scene-plan.json"
            result_path = work / "result.json"
            plan_doc: dict[str, Any] = {
                "schema_version": "0.1.0",
                "operations": [dict(op)],
                "save_blend": str(session_blend),
            }
            if session_blend.is_file() and op["op"] != "reset_scene":
                plan_doc["load_blend"] = str(session_blend)
            plan_path.write_text(json.dumps(plan_doc), encoding="utf-8")
            script = Path(__file__).with_name("worker_script.py")
            cmd = [
                str(executable),
                "--background",
                "--factory-startup",
                "--disable-autoexec",
                "--python",
                str(script),
                "--",
                str(plan_path),
                str(result_path),
            ]
            try:
                completed = subprocess.run(  # noqa: S603 — intentional controlled invoke
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=self._timeout_s,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                return ActionOutcome(
                    ok=False,
                    error={
                        "code": "BLENDER_TIMEOUT",
                        "message": f"Blender exceeded timeout {self._timeout_s}s",
                    },
                )

            if completed.returncode != 0 or not result_path.is_file():
                return ActionOutcome(
                    ok=False,
                    error={
                        "code": "BLENDER_FAILED",
                        "message": completed.stderr[-500:] or "Blender worker failed",
                        "returncode": completed.returncode,
                    },
                )
            result = json.loads(result_path.read_text(encoding="utf-8"))
            if not result.get("ok"):
                return ActionOutcome(
                    ok=False,
                    error={
                        "code": "BLENDER_WORKER_ERROR",
                        "message": str(result.get("error", "unknown")),
                    },
                )
            scene_payload = result.get("scene", {})
            if isinstance(scene_payload, Mapping):
                names = scene_payload.get("objects", [])
                if isinstance(names, list):
                    self._scene.adopt_names(
                        [str(n) for n in names],
                        saved=True if op["op"] == "save" else None,
                    )
            output: dict[str, Any] = {
                "mode": "subprocess",
                "op": op["op"],
                "action_id": op.get("action_id"),
                "scene": scene_payload if isinstance(scene_payload, dict) else {},
                "session_blend": str(session_blend),
            }
            if isinstance(scene_payload, Mapping) and "counts" in scene_payload:
                output["counts"] = scene_payload["counts"]
            return ActionOutcome(ok=True, output=MappingProxyType(output))


def _location(raw: object) -> tuple[float, float, float]:
    if not isinstance(raw, (list, tuple)) or len(raw) != 3:
        raise ValueError("location must be a 3-element array")
    return (float(raw[0]), float(raw[1]), float(raw[2]))
