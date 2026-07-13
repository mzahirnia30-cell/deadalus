"""Re-run visual QA on existing villa_grade13.blend (low-memory Cycles)."""
from __future__ import annotations

import importlib.util
import json
import math
import os
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load(name: str, rel: str):
    path = ROOT / rel
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


wc = _load("g13r_wc", "integrations/blender/wall_continuity.py")
aq = _load("g13r_aq", "integrations/blender/architect_qa.py")
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

Rect2 = wc.Rect2
footprint_delta = wc.footprint_delta
object_aabb = wc.object_aabb

X0, X1 = -5.5, 5.5
Y0, Y1 = -4.5, 4.5
WALL_EXT, SLAB_T, FTF = 0.20, 0.15, 3.0
L1_Z = FTF
WIDTH, CLEAR, GOING, MID_D, LAND_D, RISE = 1.10, 1.25, 0.28, 1.10, 1.20, FTF / 16
SOUTH_INNER = Y0 + WALL_EXT
STAIR_Y0 = SOUTH_INNER + CLEAR + 0.025
STAIR_X = (X1 - WALL_EXT) - WIDTH / 2.0 - 0.10
ALONG = 8 * GOING + MID_D + 8 * GOING + LAND_D


def outdir() -> Path:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return Path(args[0] if args else Path(__file__).parent / "output").resolve()


def look_at(cam, eye, target):
    cam.location = eye
    direction = Vector(target) - Vector(eye)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def image_stats(path: str):
    try:
        with open(path, "rb") as f:
            data = f.read()
        assert data[:8] == b"\x89PNG\r\n\x1a\n"
        i = 8
        width = height = color_type = 0
        idat = b""
        while i < len(data):
            length = int.from_bytes(data[i : i + 4], "big")
            ctype = data[i + 4 : i + 8]
            chunk = data[i + 8 : i + 8 + length]
            i += 12 + length
            if ctype == b"IHDR":
                width = int.from_bytes(chunk[0:4], "big")
                height = int.from_bytes(chunk[4:8], "big")
                color_type = chunk[9]
            elif ctype == b"IDAT":
                idat += chunk
            elif ctype == b"IEND":
                break
        raw = zlib.decompress(idat)
        bpp = {0: 1, 2: 3, 4: 2, 6: 4}.get(color_type, 3)
        stride = 1 + width * bpp
        vals = []
        for y in range(0, height, max(1, height // 40)):
            row = raw[y * stride + 1 : (y + 1) * stride]
            for x in range(0, len(row) - bpp + 1, bpp * 8):
                if bpp >= 3:
                    r, g, b = row[x], row[x + 1], row[x + 2]
                    vals.append((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0)
                else:
                    vals.append(row[x] / 255.0)
        mean = sum(vals) / len(vals)
        var = sum((v - mean) ** 2 for v in vals) / len(vals)
        return mean, math.sqrt(var)
    except Exception:
        return 0.0, 0.0


def setup_render(out: Path):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 800
    scene.render.resolution_y = 500
    scene.render.image_settings.file_format = "PNG"
    scene.render.use_persistent_data = False
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (0.60, 0.64, 0.68, 1.0)
    bg.inputs[1].default_value = 1.3
    outn = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs[0], outn.inputs[0])
    if not bpy.data.objects.get("Sun"):
        bpy.ops.object.light_add(type="SUN", location=(10, -8, 16))
        bpy.context.active_object.name = "Sun"
    bpy.data.objects["Sun"].data.energy = 4.2
    cam = bpy.data.objects.get("JuryCam")
    if not cam:
        data = bpy.data.cameras.new("JuryCam")
        cam = bpy.data.objects.new("JuryCam", data)
        bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 32
    for o in bpy.data.objects:
        if o.type == "EMPTY":
            o.hide_render = True
    out.mkdir(parents=True, exist_ok=True)
    return cam


def main():
    out = outdir()
    blend = out / "villa_grade13.blend"
    qa = out / "visual_qa"
    qa.mkdir(parents=True, exist_ok=True)
    plan = json.loads((Path(__file__).parent / "plan.json").read_text(encoding="utf-8"))
    bpy.ops.wm.open_mainfile(filepath=str(blend))

    fails = []
    info: dict = {"run_id": "run1", "fails": fails, "blend": str(blend)}
    shell = bpy.data.objects.get("WallShell_Exterior")
    if not shell:
        fails.append("no_shell")
    else:
        fp = footprint_delta(
            object_aabb(shell),
            Rect2(plan["footprint"]["x0"], plan["footprint"]["x1"], plan["footprint"]["y0"], plan["footprint"]["y1"]),
            tol_m=0.01,
        )
        info["footprint"] = fp
        if not fp["ok"]:
            fails.append("plan_tol")

    mid = bpy.data.objects.get("MainStair_MidLanding")
    top = bpy.data.objects.get("MainStair_Landing")
    info["has_mid_landing"] = mid is not None
    info["has_top_landing"] = top is not None
    if mid is None:
        fails.append("missing_mid_pagard")
    if top is None:
        fails.append("missing_top_landing")

    treads = [bpy.data.objects.get(f"MainStair_Tread_{i:02d}") for i in range(1, 17)]
    treads = [t for t in treads if t]
    info["tread_count"] = len(treads)
    if len(treads) != 16:
        fails.append(f"treads={len(treads)}")

    beds = [n for n in ("Room_Bed1", "Room_Bed2", "Room_Bed3") if bpy.data.objects.get(n)]
    if len(beds) != 3:
        fails.append("beds")

    if treads:
        a1 = object_aabb(treads[0])
        clear_m = a1.ymin - SOUTH_INNER
        info["approach_clear_m"] = round(clear_m, 3)
        if clear_m < CLEAR - 0.03:
            fails.append("approach_short")

    # Make mid پاگرد visually distinct for human QA (same geom; clearer material).
    mid_obj = bpy.data.objects.get("MainStair_MidLanding")
    if mid_obj:
        m = bpy.data.materials.get("MatMidPagard") or bpy.data.materials.new("MatMidPagard")
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.72, 0.48, 0.22, 1.0)
            if "Roughness" in bsdf.inputs:
                bsdf.inputs["Roughness"].default_value = 0.55
        if mid_obj.data.materials:
            mid_obj.data.materials[0] = m
        else:
            mid_obj.data.materials.append(m)

    # Fill light inside stair well (previous mid cam was west of PartStairW → black).
    if not bpy.data.objects.get("StairWellFill"):
        bpy.ops.object.light_add(type="AREA", location=(STAIR_X, STAIR_Y0 + 8 * GOING + MID_D / 2, SLAB_T + 8 * RISE + 1.2))
        bpy.context.active_object.name = "StairWellFill"
    fill = bpy.data.objects["StairWellFill"]
    fill.data.energy = 400
    fill.data.size = 1.8

    mid_y = STAIR_Y0 + 8 * GOING + MID_D / 2
    mid_z = SLAB_T + 8 * RISE
    cam = setup_render(qa)
    roof = bpy.data.objects.get("Roof")
    views = {
        "exterior_sw": {"eye": (-11, -10, 5.2), "target": (0, 0, 2.8), "hide_roof": False, "hide_stair_wall": False},
        "exterior_ne": {"eye": (11, 10, 5.2), "target": (0, 0, 2.8), "hide_roof": False, "hide_stair_wall": False},
        "stair_side_mid": {
            "eye": (STAIR_X - 2.6, mid_y, mid_z + 0.9),
            "target": (STAIR_X, mid_y, mid_z + 0.05),
            "hide_roof": True,
            "hide_stair_wall": True,
            "view_kind": "section",
        },
        "stair_destination": {
            "eye": (STAIR_X, STAIR_Y0 + ALONG - LAND_D * 0.35, L1_Z + 1.65),
            "target": (STAIR_X, mid_y, mid_z + 0.1),
            "hide_roof": True,
            "hide_stair_wall": False,
            "view_kind": "destination",
        },
        "stair_approach": {
            "eye": (STAIR_X, STAIR_Y0 - 0.9, 1.55),
            "target": (STAIR_X, mid_y, mid_z + 0.3),
            "hide_roof": True,
            "hide_stair_wall": False,
            "view_kind": "approach",
        },
        "stair_mid_landing": {
            "eye": (STAIR_X, mid_y - 1.35, mid_z + 1.55),
            "target": (STAIR_X, mid_y + 0.15, mid_z + 0.05),
            "hide_roof": True,
            "hide_stair_wall": False,
            "view_kind": "destination",
        },
        "top_plan": {"eye": (0, 0, 16), "target": (0, 0, 3), "hide_roof": True, "hide_stair_wall": False},
    }
    if treads:
        a1 = object_aabb(treads[0])
        cx = 0.5 * (a1.xmin + a1.xmax)
        views["stair_approach"]["eye"] = (cx, max(a1.ymin - 0.95, SOUTH_INNER + 0.25), 1.55)

    renders, luma = {}, {}
    for name, cfg in views.items():
        if roof:
            roof.hide_render = cfg["hide_roof"]
        for wn in ("L0_PartStairW", "L1_PartStairW"):
            wo = bpy.data.objects.get(wn)
            if wo:
                wo.hide_render = bool(cfg.get("hide_stair_wall"))
        if name == "top_plan":
            for o in bpy.data.objects:
                if o.name.startswith("Door_") or o.name.startswith("Win_"):
                    if o.type == "MESH":
                        o.hide_render = True
                if "Handrail" in o.name or "Baluster" in o.name or "Post" in o.name:
                    o.hide_render = True
        look_at(cam, cfg["eye"], cfg["target"])
        cam.data.type = "ORTHO" if name == "top_plan" else "PERSP"
        if name == "top_plan":
            cam.data.ortho_scale = 15
        path = str((qa / f"run1_{name}.png").resolve()).replace("\\", "/")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        if roof:
            roof.hide_render = False
        for wn in ("L0_PartStairW", "L1_PartStairW"):
            wo = bpy.data.objects.get(wn)
            if wo:
                wo.hide_render = False
        if name == "top_plan":
            for o in bpy.data.objects:
                if o.type == "MESH" and (
                    o.name.startswith("Door_") or o.name.startswith("Win_") or o.name.startswith("MainStair_")
                ):
                    o.hide_render = False
        if not os.path.isfile(path):
            fails.append(f"missing:{name}")
            continue
        mean, std = image_stats(path)
        renders[name] = path
        luma[name] = round(mean, 3)
        if mean < 0.05 or os.path.getsize(path) < 8000:
            fails.append(f"bad_render:{name}")
        print(f"RENDERED {name} luma={mean:.3f} size={os.path.getsize(path)}")

    info["renders"] = renders
    info["render_mean_luma"] = luma
    info["ok"] = len(fails) == 0
    (qa / "run1_report.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    summary = aq.build_qa_summary(
        geometric_ok=bool(info["ok"]),
        fails=fails,
        camera_cheats=aq.camera_cheat_flags(views),
        human_png_checked=False,
        extra={
            "blend": str(blend),
            "results": [info],
            "human_pending": True,
            "mid_landing_object": "MainStair_MidLanding",
            "mid_landing_z_m": round(float(mid.location.z), 3) if mid else None,
        },
    )
    (qa / "qa_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        "GRADE13_QA="
        + json.dumps(
            {
                "ok": info["ok"],
                "status": summary["status"],
                "architect_pass": summary["architect_pass"],
                "fails": fails,
                "luma": luma,
            }
        )
    )


if __name__ == "__main__":
    main()
