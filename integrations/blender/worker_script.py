"""Trusted Blender worker script — runs inside Blender (--python).

Invoked only by BlenderAdapter subprocess mode. Reads a scene-plan JSON path
and writes a result JSON path (arguments after ``--``).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _main(argv: list[str]) -> int:
    # Blender passes: blender ... --python script -- <plan> <result>
    args = argv[argv.index("--") + 1 :] if "--" in argv else argv[1:]
    if len(args) < 2:
        print("usage: worker_script.py -- <plan.json> <result.json>", file=sys.stderr)
        return 2

    plan_path = Path(args[0])
    result_path = Path(args[1])
    try:
        import bpy  # type: ignore[import-not-found]  # only available inside Blender
    except ImportError:
        result_path.write_text(
            json.dumps({"ok": False, "error": "bpy not available"}),
            encoding="utf-8",
        )
        return 1

    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    try:
        for operation in plan.get("operations", []):
            _apply(bpy, operation)
        scene = {
            "object_count": len(bpy.data.objects),
            "objects": sorted(obj.name for obj in bpy.data.objects),
        }
        result_path.write_text(
            json.dumps({"ok": True, "scene": scene}),
            encoding="utf-8",
        )
        return 0
    except Exception as exc:  # noqa: BLE001 — surface to adapter
        result_path.write_text(
            json.dumps({"ok": False, "error": str(exc)}),
            encoding="utf-8",
        )
        return 1


def _apply(bpy: object, operation: dict[str, object]) -> None:
    op = str(operation.get("op", ""))
    params = operation.get("parameters", {})
    if not isinstance(params, dict):
        raise ValueError("parameters must be an object")

    if op == "reset_scene":
        bpy.ops.wm.read_factory_settings(use_empty=True)  # type: ignore[attr-defined]
    elif op == "create_cube":
        name = str(params.get("name", "Cube"))
        bpy.ops.mesh.primitive_cube_add()  # type: ignore[attr-defined]
        obj = bpy.context.active_object  # type: ignore[attr-defined]
        obj.name = name
        if "location" in params:
            loc = params["location"]
            if isinstance(loc, list) and len(loc) == 3:
                obj.location = (float(loc[0]), float(loc[1]), float(loc[2]))
    elif op == "set_transform":
        name = str(params.get("name", ""))
        obj = bpy.data.objects.get(name)  # type: ignore[attr-defined]
        if obj is None:
            raise KeyError(f"unknown object: {name}")
        if "location" in params:
            loc = params["location"]
            if isinstance(loc, list) and len(loc) == 3:
                obj.location = (float(loc[0]), float(loc[1]), float(loc[2]))
    elif op == "save":
        # Path may be provided; default skips disk write in CI without paths.
        path = params.get("path")
        if isinstance(path, str) and path:
            bpy.ops.wm.save_as_mainfile(filepath=path)  # type: ignore[attr-defined]
    elif op == "validate":
        return
    else:
        raise ValueError(f"unsupported op: {op}")


if __name__ == "__main__":
    raise SystemExit(_main(sys.argv))
