"""Trusted Blender worker script — runs inside Blender (--python).

Invoked only by BlenderAdapter subprocess mode. Reads a scene-plan JSON path
and writes a result JSON path (arguments after ``--``).

Supports optional ``load_blend`` / ``save_blend`` so a GoalExecutionSession can
accumulate multi-action scenes across RuntimeEngine action dispatches.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

_SCRIPT_DIR = Path(__file__).resolve().parent
_ROOT = Path(__file__).resolve().parents[2]
if str(_SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPT_DIR))
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from worker_assemblies import (  # noqa: E402
    create_door_assembly,
    create_stair_flight,
    create_window_assembly,
)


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
        load_blend = plan.get("load_blend")
        if isinstance(load_blend, str) and load_blend and Path(load_blend).is_file():
            bpy.ops.wm.open_mainfile(filepath=load_blend)

        for operation in plan.get("operations", []):
            _apply(bpy, operation)

        save_blend = plan.get("save_blend")
        if isinstance(save_blend, str) and save_blend:
            Path(save_blend).parent.mkdir(parents=True, exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=save_blend)

        names = sorted(obj.name for obj in bpy.data.objects)
        scene = {
            "object_count": len(names),
            "objects": names,
            "counts": {
                "units": sum(1 for n in names if n.startswith("Unit_")),
                "doors": sum(1 for n in names if n.startswith("Door_")),
                "windows": sum(1 for n in names if n.startswith("Window_")),
            },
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


def _box_mesh(bpy: object, name: str, size: tuple[float, float, float]) -> object:
    """Create a named mesh datablock sized as a box (full extents)."""
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=(0.0, 0.0, 0.0))  # type: ignore[attr-defined]
    obj = bpy.context.active_object  # type: ignore[attr-defined]
    obj.scale = (float(size[0]) / 2.0, float(size[1]) / 2.0, float(size[2]) / 2.0)
    bpy.ops.object.transform_apply(scale=True)  # type: ignore[attr-defined]
    mesh = obj.data
    mesh.name = name
    bpy.data.objects.remove(obj, do_unlink=True)  # type: ignore[attr-defined]
    return mesh


def _carve_into_mesh(
    bpy: object,
    target_mesh: object,
    *,
    cutter_size: tuple[float, float, float],
    cutter_location: tuple[float, float, float],
    carve_id: str,
) -> object:
    """Boolean-difference a cutter from ``target_mesh`` (one-shot template carve)."""
    host = bpy.data.objects.new(f"_host_{carve_id}", target_mesh)  # type: ignore[attr-defined]
    bpy.context.collection.objects.link(host)  # type: ignore[attr-defined]
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=cutter_location)  # type: ignore[attr-defined]
    cutter = bpy.context.active_object  # type: ignore[attr-defined]
    cutter.name = f"_cutter_{carve_id}"
    cutter.scale = (
        float(cutter_size[0]) / 2.0,
        float(cutter_size[1]) / 2.0,
        float(cutter_size[2]) / 2.0,
    )
    bpy.ops.object.transform_apply(scale=True)  # type: ignore[attr-defined]
    mod = host.modifiers.new(name=f"Carve_{carve_id}", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    bpy.context.view_layer.objects.active = host  # type: ignore[attr-defined]
    host.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)  # type: ignore[attr-defined]
    bpy.data.objects.remove(cutter, do_unlink=True)  # type: ignore[attr-defined]
    carved = host.data
    bpy.data.objects.remove(host, do_unlink=True)  # type: ignore[attr-defined]
    return carved


def _create_housing_complex(bpy: object, params: dict[str, object]) -> None:
    """Procedural grid of apartment cells with door/window openings (no imported map).

    Uses shared mesh datablocks (linked objects) so 1000 units stay feasible:
    one unit shell with boolean door/window carves, plus door/window panel meshes.
    """
    units = int(params.get("units", 0))
    cols = int(params.get("cols", 1))
    rows = int(params.get("rows", 1))
    floors = int(params.get("floors", 1))
    if units <= 0:
        raise ValueError("units must be > 0")
    if cols * rows * floors < units:
        raise ValueError("cols*rows*floors must be >= units")

    unit_w, unit_d, unit_h = 4.0, 4.0, 3.0
    gap_x, gap_y = 1.5, 2.0

    unit_mesh = _box_mesh(bpy, "UnitTemplateMesh", (unit_w, unit_d, unit_h))
    # Door opening on -Y facade; window opening on +Y facade (reuse carve pattern).
    unit_mesh = _carve_into_mesh(
        bpy,
        unit_mesh,
        cutter_size=(0.9, 0.6, 2.1),
        cutter_location=(0.0, -unit_d / 2.0, -0.35),
        carve_id="DoorOpening",
    )
    unit_mesh = _carve_into_mesh(
        bpy,
        unit_mesh,
        cutter_size=(1.0, 0.6, 1.0),
        cutter_location=(0.0, unit_d / 2.0, 0.35),
        carve_id="WindowOpening",
    )
    door_mesh = _box_mesh(bpy, "DoorTemplateMesh", (0.85, 0.12, 2.0))
    window_mesh = _box_mesh(bpy, "WindowTemplateMesh", (0.95, 0.12, 0.9))

    created = 0
    collection = bpy.context.collection  # type: ignore[attr-defined]
    for floor in range(floors):
        for row in range(rows):
            for col in range(cols):
                if created >= units:
                    break
                created += 1
                idx = f"{created:04d}"
                x = float(col) * (unit_w + gap_x)
                y = float(row) * (unit_d + gap_y)
                z = float(floor) * unit_h + unit_h / 2.0

                unit = bpy.data.objects.new(f"Unit_{idx}", unit_mesh)  # type: ignore[attr-defined]
                unit.location = (x, y, z)
                collection.objects.link(unit)

                door = bpy.data.objects.new(f"Door_{idx}", door_mesh)  # type: ignore[attr-defined]
                door.location = (x, y - unit_d / 2.0 - 0.05, z - 0.4)
                collection.objects.link(door)

                window = bpy.data.objects.new(f"Window_{idx}", window_mesh)  # type: ignore[attr-defined]
                window.location = (x, y + unit_d / 2.0 + 0.05, z + 0.35)
                collection.objects.link(window)
            if created >= units:
                break
        if created >= units:
            break

    # Ground plate sized to footprint (procedural, not an imported map asset).
    footprint_x = max(cols * (unit_w + gap_x) - gap_x, unit_w) + 4.0
    footprint_y = max(rows * (unit_d + gap_y) - gap_y, unit_d) + 4.0
    ground_mesh = _box_mesh(bpy, "GroundMesh", (footprint_x, footprint_y, 0.2))
    ground = bpy.data.objects.new("Ground", ground_mesh)  # type: ignore[attr-defined]
    ground.location = (
        (cols - 1) * (unit_w + gap_x) / 2.0,
        (rows - 1) * (unit_d + gap_y) / 2.0,
        -0.1,
    )
    collection.objects.link(ground)

    # One corridor street per row-gap (lightweight; still generated, not imported).
    street_mesh = _box_mesh(bpy, "StreetTemplateMesh", (footprint_x, 1.2, 0.08))
    for row in range(max(rows - 1, 0)):
        street = bpy.data.objects.new(f"Street_R{row:02d}", street_mesh)  # type: ignore[attr-defined]
        street.location = (
            (cols - 1) * (unit_w + gap_x) / 2.0,
            row * (unit_d + gap_y) + unit_d + gap_y / 2.0,
            0.04,
        )
        collection.objects.link(street)


def _apply(bpy: object, operation: dict[str, object]) -> None:
    op = str(operation.get("op", ""))
    params = operation.get("parameters", {})
    if not isinstance(params, dict):
        raise ValueError("parameters must be an object")

    if op == "reset_scene":
        bpy.ops.wm.read_factory_settings(use_empty=True)  # type: ignore[attr-defined]
    elif op == "create_cube":
        name = str(params.get("name", "Cube"))
        # Prefer explicit full ``size`` [sx,sy,sz]. Legacy ``scale`` is Blender
        # half-extents on a size-2 cube (final dims = 2*scale) — bake into mesh
        # so object.scale stays (1,1,1) (ADR-0022; avoids non-uniform scale warning).
        loc = (0.0, 0.0, 0.0)
        if "location" in params:
            raw_loc = params["location"]
            if isinstance(raw_loc, list) and len(raw_loc) == 3:
                loc = (float(raw_loc[0]), float(raw_loc[1]), float(raw_loc[2]))
        full_size: tuple[float, float, float]
        if "size" in params and isinstance(params["size"], list) and len(params["size"]) == 3:
            sz = params["size"]
            full_size = (float(sz[0]), float(sz[1]), float(sz[2]))
        elif "scale" in params and isinstance(params["scale"], list) and len(params["scale"]) == 3:
            sc = params["scale"]
            full_size = (2.0 * float(sc[0]), 2.0 * float(sc[1]), 2.0 * float(sc[2]))
        else:
            full_size = (2.0, 2.0, 2.0)
        from worker_assemblies import _place_box  # local import inside Blender

        _place_box(bpy, name=name, location=loc, size=full_size)
    elif op == "set_transform":
        name = str(params.get("name", ""))
        obj = bpy.data.objects.get(name)  # type: ignore[attr-defined]
        if obj is None:
            raise KeyError(f"unknown object: {name}")
        if "location" in params:
            loc = params["location"]
            if isinstance(loc, list) and len(loc) == 3:
                obj.location = (float(loc[0]), float(loc[1]), float(loc[2]))
        if "scale" in params:
            scale = params["scale"]
            if isinstance(scale, list) and len(scale) == 3:
                bpy.ops.object.select_all(action="DESELECT")  # type: ignore[attr-defined]
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj  # type: ignore[attr-defined]
                obj.scale = (float(scale[0]), float(scale[1]), float(scale[2]))
                bpy.ops.object.transform_apply(  # type: ignore[attr-defined]
                    location=False, rotation=False, scale=True
                )
    elif op == "create_street":
        name = str(params.get("name", "Street"))
        loc = (0.0, 0.0, 0.05)
        if "location" in params:
            raw_loc = params["location"]
            if isinstance(raw_loc, list) and len(raw_loc) == 3:
                loc = (float(raw_loc[0]), float(raw_loc[1]), float(raw_loc[2]))
        if "scale" in params and isinstance(params["scale"], list) and len(params["scale"]) == 3:
            sc = params["scale"]
            full_size = (2.0 * float(sc[0]), 2.0 * float(sc[1]), 2.0 * float(sc[2]))
        else:
            full_size = (8.0, 1.2, 0.1)
        from worker_assemblies import _place_box

        _place_box(bpy, name=name, location=loc, size=full_size)
    elif op == "carve_opening":
        target_name = str(params.get("target", ""))
        opening_id = str(params.get("opening_id", "Opening"))
        target = bpy.data.objects.get(target_name)  # type: ignore[attr-defined]
        if target is None:
            raise KeyError(f"unknown object: {target_name}")
        cutter_loc = params.get("location", [0.0, 0.0, 1.0])
        cutter_scale = params.get("scale", [0.4, 0.2, 0.4])
        if not isinstance(cutter_loc, list) or len(cutter_loc) != 3:
            raise ValueError("carve_opening location must be a 3-element array")
        if not isinstance(cutter_scale, list) or len(cutter_scale) != 3:
            raise ValueError("carve_opening scale must be a 3-element array")
        bpy.ops.mesh.primitive_cube_add()  # type: ignore[attr-defined]
        cutter = bpy.context.active_object  # type: ignore[attr-defined]
        cutter.name = f"_cutter_{opening_id}"
        cutter.location = (
            float(cutter_loc[0]),
            float(cutter_loc[1]),
            float(cutter_loc[2]),
        )
        cutter.scale = (
            float(cutter_scale[0]),
            float(cutter_scale[1]),
            float(cutter_scale[2]),
        )
        mod = target.modifiers.new(name=f"Carve_{opening_id}", type="BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cutter
        bpy.context.view_layer.objects.active = target  # type: ignore[attr-defined]
        target.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)  # type: ignore[attr-defined]
        bpy.data.objects.remove(cutter, do_unlink=True)  # type: ignore[attr-defined]
        # Empty marker so observation can assert the carve id without keeping cutter mesh.
        bpy.ops.object.empty_add(type="PLAIN_AXES")  # type: ignore[attr-defined]
        marker = bpy.context.active_object  # type: ignore[attr-defined]
        marker.name = opening_id
        marker.location = (
            float(cutter_loc[0]),
            float(cutter_loc[1]),
            float(cutter_loc[2]),
        )
    elif op == "create_housing_complex":
        _create_housing_complex(bpy, params)
    elif op == "create_door_assembly":
        create_door_assembly(bpy, params)
    elif op == "create_window_assembly":
        create_window_assembly(bpy, params)
    elif op == "create_stair_flight":
        create_stair_flight(bpy, params)
    elif op == "create_rect_wall_shell":
        # Continuous perimeter (EP-001) — load helpers by path (avoid integrations.__init__).
        import importlib.util
        import sys as _sys

        wc_path = _ROOT / "integrations" / "blender" / "wall_continuity.py"
        mod_name = "daedalus_wall_continuity"
        if mod_name in _sys.modules:
            wc = _sys.modules[mod_name]
        else:
            spec = importlib.util.spec_from_file_location(mod_name, wc_path)
            assert spec and spec.loader
            wc = importlib.util.module_from_spec(spec)
            _sys.modules[mod_name] = wc
            spec.loader.exec_module(wc)
        name = str(params.get("name", "WallShell"))
        x0 = float(params.get("x0", -1.0))
        x1 = float(params.get("x1", 1.0))
        y0 = float(params.get("y0", -1.0))
        y1 = float(params.get("y1", 1.0))
        z0 = float(params.get("z0", 0.0))
        z1 = float(params.get("z1", 3.0))
        thickness = float(params.get("thickness", 0.2))
        wc.build_rect_wall_shell(
            name, wc.Rect2(x0, x1, y0, y1), z0=z0, z1=z1, thickness=thickness
        )
    elif op == "create_wall_partition":
        import importlib.util
        import sys as _sys

        wc_path = _ROOT / "integrations" / "blender" / "wall_continuity.py"
        mod_name = "daedalus_wall_continuity"
        if mod_name in _sys.modules:
            wc = _sys.modules[mod_name]
        else:
            spec = importlib.util.spec_from_file_location(mod_name, wc_path)
            assert spec and spec.loader
            wc = importlib.util.module_from_spec(spec)
            _sys.modules[mod_name] = wc
            spec.loader.exec_module(wc)
        wc.build_partition(
            str(params.get("name", "Partition")),
            x0=float(params.get("x0", 0.0)),
            y0=float(params.get("y0", 0.0)),
            x1=float(params.get("x1", 0.0)),
            y1=float(params.get("y1", 0.0)),
            thickness=float(params.get("thickness", 0.12)),
            z0=float(params.get("z0", 0.0)),
            z1=float(params.get("z1", 3.0)),
            end_overlap=float(params.get("end_overlap", 0.05)),
        )
    elif op == "assign_material":
        target_name = str(params.get("target", ""))
        mat_name = str(params.get("material", "Material"))
        color = params.get("color", [0.8, 0.8, 0.8])
        target = bpy.data.objects.get(target_name)  # type: ignore[attr-defined]
        if target is None:
            raise KeyError(f"unknown object: {target_name}")
        if not hasattr(target, "data") or target.data is None:
            raise ValueError(f"object has no mesh data: {target_name}")
        mat = bpy.data.materials.get(mat_name)  # type: ignore[attr-defined]
        if mat is None:
            mat = bpy.data.materials.new(name=mat_name)  # type: ignore[attr-defined]
            mat.use_nodes = True
            nodes = mat.node_tree.nodes
            bsdf = nodes.get("Principled BSDF")
            if bsdf is not None and isinstance(color, list) and len(color) >= 3:
                bsdf.inputs["Base Color"].default_value = (
                    float(color[0]),
                    float(color[1]),
                    float(color[2]),
                    1.0,
                )
        if target.data.materials:
            target.data.materials[0] = mat
        else:
            target.data.materials.append(mat)
    elif op == "save":
        path = params.get("path")
        if isinstance(path, str) and path:
            bpy.ops.wm.save_as_mainfile(filepath=path)  # type: ignore[attr-defined]
    elif op == "validate":
        return
    else:
        raise ValueError(f"unsupported op: {op}")


if __name__ == "__main__":
    raise SystemExit(_main(sys.argv))
