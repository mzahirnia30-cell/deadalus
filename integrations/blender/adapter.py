"""Blender ExecutionAdapter — process boundary; default mode needs no Blender install.

Modes:
- ``in_memory`` (default): deterministic scene model for tests and CI (ADR-0016).
- ``subprocess``: invoke configured Blender executable per ADR-0002; requires
  ``blender_executable`` and raises if unavailable.

Core packages never import this module.
"""

from __future__ import annotations

import json
import os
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
    SUPPORTED = frozenset({"reset_scene", "create_cube", "set_transform", "save", "validate"})

    def __init__(
        self,
        *,
        mode: Mode = "in_memory",
        blender_executable: str | None = None,
        timeout_s: float = 60.0,
    ) -> None:
        self._mode = mode
        self._executable = blender_executable or os.environ.get("DAEDALUS_BLENDER")
        self._timeout_s = timeout_s
        self._scene = InMemoryBlenderScene()
        self._translator = SceneTranslator()

    @property
    def capability_id(self) -> str:
        return self.CAPABILITY_ID

    @property
    def is_simulated(self) -> bool:
        """True for in-memory mode (no external Blender process)."""
        return self._mode == "in_memory"

    def supports(self, action_type: str) -> bool:
        return action_type in self.SUPPORTED

    def observe_scene(self) -> SceneState:
        return self._scene.state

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

        with tempfile.TemporaryDirectory(prefix="daedalus-blender-") as tmp:
            work = Path(tmp)
            plan_path = work / "scene-plan.json"
            result_path = work / "result.json"
            plan_path.write_text(
                json.dumps({"schema_version": "0.1.0", "operations": [dict(op)]}),
                encoding="utf-8",
            )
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
            return ActionOutcome(
                ok=True,
                output=MappingProxyType(
                    {
                        "mode": "subprocess",
                        "op": op["op"],
                        "action_id": op.get("action_id"),
                        "scene": scene_payload if isinstance(scene_payload, dict) else {},
                    }
                ),
            )


def _location(raw: object) -> tuple[float, float, float]:
    if not isinstance(raw, (list, tuple)) or len(raw) != 3:
        raise ValueError("location must be a 3-element array")
    return (float(raw[0]), float(raw[1]), float(raw[2]))
