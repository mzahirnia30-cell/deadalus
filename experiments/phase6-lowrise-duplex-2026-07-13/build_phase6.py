"""Phase 6 — Stage 2 low-rise duplex with shared stair + mid-flight پاگرد."""

from __future__ import annotations

import importlib.util
import json
import math
import os
import struct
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


wc = _load("p6_wc", "integrations/blender/wall_continuity.py")
wa = _load("p6_wa", "integrations/blender/worker_assemblies.py")
aq = _load("p6_aq", "integrations/blender/architect_qa.py")

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

Rect2 = wc.Rect2
build_partition = wc.build_partition
build_rect_wall_shell = wc.build_rect_wall_shell
create_box = wc.create_box
boolean_difference = wc.boolean_difference
footprint_delta = wc.footprint_delta
object_aabb = wc.object_aabb
create_door_assembly = wa.create_door_assembly
create_stair_flight = wa.create_stair_flight
create_window_assembly = wa.create_window_assembly

# Two stacked units sharing east stair; footprint 12×10 m, FTF 3.0 → 16 risers → mid پاگرد.
X0, X1 = -6.0, 6.0
Y0, Y1 = -5.0, 5.0
WALL_EXT, WALL_INT = 0.20, 0.12
SLAB_T, FTF = 0.15, 3.0
WALL_H = FTF * 2
L1_Z = FTF
ROOF_Z = WALL_H + 0.05
WIDTH, CLEAR, RISERS = 1.10, 1.20, 16
RISE, GOING, MID_D, LAND_D, NOSING = FTF / RISERS, 0.28, 1.10, 1.20, 0.025
SOUTH_INNER = Y0 + WALL_EXT
NORTH_INNER = Y1 - WALL_EXT
WEST_INNER = X0 + WALL_EXT
EAST_INNER = X1 - WALL_EXT
STAIR_Y0 = SOUTH_INNER + CLEAR + NOSING
STAIR_X = EAST_INNER - WIDTH / 2.0 - 0.12
STAIR_LEFT = STAIR_X - WIDTH / 2.0
ALONG = 8 * GOING + MID_D + 8 * GOING + LAND_D
PARTY_X = 0.0  # party wall between Unit A (west) and Unit B (east of living, west of stair)


def outdir() -> Path:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    return Path(args[0] if args else Path(__file__).parent / "output").resolve()


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def mat(obj, name: str, color, rough=0.5) -> None:
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = rough
    if obj.data.materials:
        obj.data.materials[0] = m
    else:
        obj.data.materials.append(m)


def carve(host, oid, loc, size) -> None:
    c = create_box(f"_c_{oid}", loc[0], loc[1], loc[2], size[0], size[1], size[2])
    boolean_difference(host, c, name=f"Carve_{oid}")


def empty(name, xyz) -> None:
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.25
    e.location = xyz
    e.hide_render = True
    bpy.context.collection.objects.link(e)


def look_at(cam, eye, target) -> None:
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()


def image_stats(path: str) -> tuple[float, float]:
    try:
        data = Path(path).read_bytes()
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            return 0.0, 0.0
        pos, idat, width, height, color_type = 8, b"", 0, 0, 0
        while pos + 8 <= len(data):
            length = struct.unpack(">I", data[pos : pos + 4])[0]
            ctype = data[pos + 4 : pos + 8]
            chunk = data[pos + 8 : pos + 8 + length]
            pos += 12 + length
            if ctype == b"IHDR":
                width, height, color_type = struct.unpack(">II", chunk[:8])[0:2] + (chunk[9],)
                width = struct.unpack(">I", chunk[0:4])[0]
                height = struct.unpack(">I", chunk[4:8])[0]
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


def build() -> dict:
    clear_scene()
    bpy.context.scene.unit_settings.system = "METRIC"
    rect = Rect2(X0, X1, Y0, Y1)
    inner = rect.inset(WALL_EXT)
    report = {"mechanisms": [], "units": ["A", "B"], "stair": {}}

    ground = create_box("GroundPlane", 0, 0, -0.05, 22, 18, 0.1)
    mat(ground, "MatGround", (0.40, 0.44, 0.38), 0.9)
    l0 = create_box("L0_FloorSlab", 0, 0, SLAB_T / 2, inner.width(), inner.depth(), SLAB_T)
    mat(l0, "MatFloor", (0.70, 0.64, 0.54), 0.65)
    l1 = create_box("L1_FloorSlab", 0, 0, L1_Z + SLAB_T / 2, inner.width(), inner.depth(), SLAB_T)
    mat(l1, "MatFloor", (0.70, 0.64, 0.54), 0.65)

    shell = build_rect_wall_shell("WallShell_Exterior", rect, z0=0, z1=WALL_H, thickness=WALL_EXT)
    mat(shell, "MatWall", (0.90, 0.88, 0.84), 0.48)
    report["mechanisms"].append("continuous_facade_shell")

    z0l0, z0l1 = SLAB_T - 0.01, L1_Z + SLAB_T - 0.01
    stair_cx = STAIR_LEFT - WALL_INT / 2 - 0.02
    # Party wall + unit partitions (story-scoped)
    specs = [
        ("L0_PartyNS", PARTY_X, SOUTH_INNER, PARTY_X, NORTH_INNER, z0l0, FTF),
        ("L0_PartStairW", stair_cx, SOUTH_INNER + 0.05, stair_cx, STAIR_Y0 + 8 * GOING + MID_D - 0.05, z0l0, FTF),
        ("L0_UnitA_EW", WEST_INNER, 0.4, PARTY_X - WALL_INT / 2, 0.4, z0l0, FTF),
        ("L0_UnitB_EW", PARTY_X + WALL_INT / 2, 0.4, stair_cx, 0.4, z0l0, FTF),
        ("L1_PartyNS", PARTY_X, SOUTH_INNER, PARTY_X, NORTH_INNER, z0l1, WALL_H),
        ("L1_PartStairW", stair_cx, SOUTH_INNER + 0.05, stair_cx, STAIR_Y0 + 8 * GOING + MID_D - 0.05, z0l1, WALL_H),
        ("L1_UnitA_EW", WEST_INNER, 0.4, PARTY_X - WALL_INT / 2, 0.4, z0l1, WALL_H),
        ("L1_UnitB_EW", PARTY_X + WALL_INT / 2, 0.4, stair_cx, 0.4, z0l1, WALL_H),
    ]
    for name, x0, y0, x1, y1, z0, z1 in specs:
        p = build_partition(
            name, x0=x0, y0=y0, x1=x1, y1=y1, thickness=WALL_INT, z0=z0, z1=z1, end_overlap=0.03
        )
        mat(p, "MatWallInt", (0.94, 0.92, 0.88), 0.55)

    roof = create_box("Roof", 0, 0, ROOF_Z + 0.08, rect.width() + 0.4, rect.depth() + 0.4, 0.16)
    mat(roof, "MatRoof", (0.34, 0.20, 0.14), 0.7)

    create_stair_flight(
        bpy,
        {
            "name": "SharedStair",
            "location": [STAIR_X, STAIR_Y0, SLAB_T],
            "direction": "+Y",
            "rise": RISE,
            "going": GOING,
            "riser_count": RISERS,
            "width": WIDTH,
            "with_handrail": True,
            "with_stringers": False,
            "with_landing": True,
            "landing_depth": LAND_D,
            "mid_landing_depth": MID_D,
            "max_risers_per_flight": 12,
            "with_mid_landing": "auto",
            "nosing": NOSING,
        },
    )
    report["mechanisms"].append("shared_stair_mid_pagard_8_plus_8")
    report["stair"] = {
        "name": "SharedStair",
        "risers": RISERS,
        "mid_landing": "SharedStair_MidLanding",
        "top_landing": "SharedStair_Landing",
        "max_risers_per_flight": 12,
    }

    well_y0 = STAIR_Y0 - 0.08
    well_y1 = STAIR_Y0 + 8 * GOING + MID_D + 8 * GOING + 0.08
    carve(
        l1,
        "OpeningStairWell",
        [STAIR_X, 0.5 * (well_y0 + well_y1), L1_Z + SLAB_T / 2],
        [WIDTH + 0.30, well_y1 - well_y0, SLAB_T + 0.22],
    )

    def face(y=None, x=None):
        if y == "S":
            return Y0 + WALL_EXT / 2
        if y == "N":
            return Y1 - WALL_EXT / 2
        if x == "W":
            return X0 + WALL_EXT / 2
        if x == "E":
            return X1 - WALL_EXT / 2
        return 0.0

    # Unit entries from south (A west, B east of party)
    for dname, x in (("Door_UnitA", -3.0), ("Door_UnitB", 2.2)):
        loc = [x, face(y="S"), 1.15]
        carve(shell, f"Op{dname}", loc, [1.0, WALL_EXT + 0.02, 2.20])
        create_door_assembly(
            bpy,
            {"name": dname, "location": loc, "width": 0.95, "height": 2.10, "facing": "+Y", "glazed": True, "frame_depth": WALL_EXT},
        )

    # Unit doors onto shared stair hall (through PartStairW)
    host = bpy.data.objects["L0_PartStairW"]
    for dname, y in (("Door_StairA", -2.0), ("Door_StairB", 1.5)):
        loc = [stair_cx, y, 1.15]
        carve(host, f"Op{dname}", loc, [WALL_INT + 0.05, 0.95, 2.18])
        create_door_assembly(
            bpy,
            {"name": dname, "location": loc, "width": 0.90, "height": 2.10, "facing": "+X", "glazed": False, "frame_depth": WALL_INT},
        )
    host1 = bpy.data.objects["L1_PartStairW"]
    for dname, y in (("Door_StairA_L1", -2.0), ("Door_StairB_L1", 1.5)):
        loc = [stair_cx, y, L1_Z + 1.15]
        carve(host1, f"Op{dname}", loc, [WALL_INT + 0.05, 0.95, 2.18])
        create_door_assembly(
            bpy,
            {"name": dname, "location": loc, "width": 0.90, "height": 2.10, "facing": "+X", "glazed": False, "frame_depth": WALL_INT},
        )

    windows = [
        ("Win_A_Living", [face(x="W"), 2.5, 1.65], 1.70, 1.50, "+X"),
        ("Win_A_Bed", [face(x="W"), -2.2, L1_Z + 1.55], 1.40, 1.30, "+X"),
        ("Win_B_Living", [2.5, face(y="N"), 1.55], 1.50, 1.30, "-Y"),
        ("Win_B_Bed", [2.5, face(y="N"), L1_Z + 1.55], 1.40, 1.30, "-Y"),
        ("Win_Stair", [face(x="E"), STAIR_Y0 + 8 * GOING + MID_D / 2, 2.0], 0.80, 1.20, "-X"),
    ]
    for i, (wname, loc, w, h, facing) in enumerate(windows):
        depth = WALL_EXT + 0.02
        size = (w + 0.04, depth, h + 0.04) if facing in ("+Y", "-Y") else (depth, w + 0.04, h + 0.04)
        carve(shell, f"WinOp{i}", loc, size)
        create_window_assembly(
            bpy,
            {"name": wname, "location": loc, "width": w, "height": h, "facing": facing, "frame_depth": WALL_EXT},
        )
    report["mechanisms"].append("unit_fenestration_complete")

    for n, xyz in [
        ("Unit_A_Living", (-3.0, 2.5, 0.15)),
        ("Unit_A_Sleep", (-3.0, -2.2, 3.15)),
        ("Unit_B_Living", (2.5, 2.5, 0.15)),
        ("Unit_B_Sleep", (2.5, -2.2, 3.15)),
        ("SharedStair_Hall", (STAIR_X, STAIR_Y0 + 1.0, 0.15)),
        ("StairEntry_Arrow", (STAIR_X, STAIR_Y0 - CLEAR / 2, 0.2)),
    ]:
        empty(n, xyz)
    return report


def setup_render(out: Path):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 800
    scene.render.resolution_y = 500
    scene.render.image_settings.file_format = "PNG"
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
    mid_y = STAIR_Y0 + 8 * GOING + MID_D / 2
    mid_z = SLAB_T + 8 * RISE
    if not bpy.data.objects.get("StairWellFill"):
        bpy.ops.object.light_add(type="AREA", location=(STAIR_X, mid_y, mid_z + 1.2))
        bpy.context.active_object.name = "StairWellFill"
    bpy.data.objects["StairWellFill"].data.energy = 400
    bpy.data.objects["StairWellFill"].data.size = 1.8
    cam = bpy.data.objects.get("Phase6Cam")
    if not cam:
        data = bpy.data.cameras.new("Phase6Cam")
        cam = bpy.data.objects.new("Phase6Cam", data)
        bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 32
    for o in bpy.data.objects:
        if o.type == "EMPTY":
            o.hide_render = True
    out.mkdir(parents=True, exist_ok=True)
    return cam


def run_qa(out: Path, plan: dict) -> dict:
    fails = []
    info: dict = {"fails": fails}
    shell = bpy.data.objects.get("WallShell_Exterior")
    if not shell:
        fails.append("no_shell")
        info["ok"] = False
        return info
    fp = footprint_delta(
        object_aabb(shell),
        Rect2(plan["footprint"]["x0"], plan["footprint"]["x1"], plan["footprint"]["y0"], plan["footprint"]["y1"]),
        tol_m=0.01,
    )
    info["footprint"] = fp
    if not fp["ok"]:
        fails.append("plan_tol")

    mid = bpy.data.objects.get("SharedStair_MidLanding")
    top = bpy.data.objects.get("SharedStair_Landing")
    info["has_mid_landing"] = mid is not None
    info["has_top_landing"] = top is not None
    if mid is None:
        fails.append("missing_mid_pagard")
    if top is None:
        fails.append("missing_top_landing")
    treads = [bpy.data.objects.get(f"SharedStair_Tread_{i:02d}") for i in range(1, 17)]
    treads = [t for t in treads if t]
    info["tread_count"] = len(treads)
    if len(treads) != 16:
        fails.append(f"treads={len(treads)}")

    if treads:
        a1 = object_aabb(treads[0])
        clear_m = a1.ymin - SOUTH_INNER
        info["approach_clear_m"] = round(clear_m, 3)
        if clear_m < CLEAR - 0.03:
            fails.append("approach_short")

    mid_y = STAIR_Y0 + 8 * GOING + MID_D / 2
    mid_z = SLAB_T + 8 * RISE
    cam = setup_render(out)
    roof = bpy.data.objects.get("Roof")
    views = {
        "exterior_sw": {
            "eye": (-12, -11, 5.5),
            "target": (0, 0, 3.0),
            "hide_roof": False,
            "hide_stair_wall": False,
            "view_kind": "exterior",
        },
        "stair_mid_landing": {
            "eye": (STAIR_X, mid_y - 1.35, mid_z + 1.55),
            "target": (STAIR_X, mid_y + 0.15, mid_z + 0.05),
            "hide_roof": True,
            "hide_stair_wall": False,
            "view_kind": "destination",
        },
        "stair_side_mid": {
            "eye": (STAIR_X - 2.6, mid_y, mid_z + 0.9),
            "target": (STAIR_X, mid_y, mid_z + 0.05),
            "hide_roof": True,
            "hide_stair_wall": True,
            "view_kind": "section",
        },
        "top_plan": {
            "eye": (0, 0, 18),
            "target": (0, 0, 3),
            "hide_roof": True,
            "hide_stair_wall": False,
            "view_kind": "plan",
        },
    }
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
                if o.type == "MESH" and (o.name.startswith("Door_") or o.name.startswith("Win_")):
                    o.hide_render = True
                if "Handrail" in o.name or "Baluster" in o.name or "Post" in o.name:
                    o.hide_render = True
        look_at(cam, cfg["eye"], cfg["target"])
        cam.data.type = "ORTHO" if name == "top_plan" else "PERSP"
        if name == "top_plan":
            cam.data.ortho_scale = 16
        path = str((out / f"p6_{name}.png").resolve()).replace("\\", "/")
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
                    o.name.startswith("Door_") or o.name.startswith("Win_") or o.name.startswith("SharedStair_")
                ):
                    o.hide_render = False
        if not os.path.isfile(path):
            fails.append(f"missing:{name}")
            continue
        mean, _ = image_stats(path)
        renders[name] = path
        luma[name] = round(mean, 3)
        if mean < 0.05 or os.path.getsize(path) < 8000:
            fails.append(f"bad_render:{name}")
        print(f"RENDERED {name} luma={mean:.3f}")

    info["renders"] = renders
    info["render_mean_luma"] = luma
    info["ok"] = len(fails) == 0
    return info


def main() -> None:
    out = outdir()
    qa = out / "visual_qa"
    qa.mkdir(parents=True, exist_ok=True)
    plan = json.loads((Path(__file__).parent / "plan.json").read_text(encoding="utf-8"))
    build_report = build()
    blend = out / "phase6_duplex.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    bpy.ops.wm.open_mainfile(filepath=str(blend))
    info = run_qa(qa, plan)
    info["blend"] = str(blend)
    info["build"] = build_report
    (qa / "qa_report.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    summary = aq.build_qa_summary(
        geometric_ok=bool(info.get("ok")),
        fails=info.get("fails") or [],
        camera_cheats=aq.camera_cheat_flags(
            {
                "stair_mid_landing": {"view_kind": "destination", "hide_stair_wall": False},
                "stair_side_mid": {"view_kind": "section", "hide_stair_wall": True},
            }
        ),
        human_png_checked=False,
        extra={
            "blend": str(blend),
            "mid_landing_object": "SharedStair_MidLanding",
            "human_pending": True,
        },
    )
    (qa / "qa_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print("PHASE6=" + json.dumps(summary, default=str))


if __name__ == "__main__":
    main()
