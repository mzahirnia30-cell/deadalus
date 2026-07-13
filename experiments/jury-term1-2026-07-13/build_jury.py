"""Term-1 jury villa builder — continuous facade, inset slabs, readable stair path.

Mechanisms baked from prior BLOCKED E1 (not tips — causal fixes):
1. One exterior shell spanning both stories → no mid-band coplanar seam.
2. Slabs inset to inner clear → no exterior slab-edge z-fight bands.
3. Stair well carve covers RUN only → landing sits in L1 floor, not floating in void.
4. Renders hide Empties; destination shows last treads + landing + corridor.
5. Openings cut through full wall thickness; assemblies centered in wall.
"""

from __future__ import annotations

import importlib.util
import json
import math
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _load(name: str, rel: str):
    path = ROOT / rel
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ImportError(rel)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


wc = _load("jury_wall_continuity", "integrations/blender/wall_continuity.py")
wa = _load("jury_worker_assemblies", "integrations/blender/worker_assemblies.py")
aq = _load("jury_architect_qa", "integrations/blender/architect_qa.py")

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

Rect2 = wc.Rect2
build_partition = wc.build_partition
build_rect_wall_shell = wc.build_rect_wall_shell
create_box = wc.create_box
boolean_difference = wc.boolean_difference
footprint_delta = wc.footprint_delta
object_aabb = wc.object_aabb
sample_polyline = wc.sample_polyline
create_door_assembly = wa.create_door_assembly
create_stair_flight = wa.create_stair_flight
create_window_assembly = wa.create_window_assembly

# --- Geometry (meters) ---
X0, X1 = -5.0, 5.0
Y0, Y1 = -4.0, 4.0
WALL_EXT = 0.20
WALL_INT = 0.12
SLAB_T = 0.15
FTF = 3.0
STORIES = 2
WALL_H_TOTAL = FTF * STORIES  # continuous facade
L1_Z = FTF
ROOF_Z = WALL_H_TOTAL + 0.05

WIDTH = 1.10
CLEAR = 1.25
RISERS = 16  # slightly cleaner rise for 3.0 m
RISE = FTF / RISERS
GOING = 0.280
LANDING_D = 1.20
NOSING = 0.025

SOUTH_INNER = Y0 + WALL_EXT
NORTH_INNER = Y1 - WALL_EXT
WEST_INNER = X0 + WALL_EXT
EAST_INNER = X1 - WALL_EXT

STAIR_Y0 = SOUTH_INNER + CLEAR + NOSING
STAIR_X = EAST_INNER - WIDTH / 2.0 - 0.08
STAIR_LEFT = STAIR_X - WIDTH / 2.0
TOTAL_RUN = RISERS * GOING
LANDING_Y0 = STAIR_Y0 + TOTAL_RUN
LANDING_Y1 = LANDING_Y0 + LANDING_D
FLOOR_TOP = SLAB_T

CORR_N = 0.55
CORR_S = -0.75


def attempt_dir() -> Path:
    argv = sys.argv
    args = argv[argv.index("--") + 1 :] if "--" in argv else []
    if not args:
        raise SystemExit("usage: blender --python build_jury.py -- <attempt_dir>")
    return Path(args[0]).resolve()


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def assign_mat(obj, name: str, color: tuple[float, float, float], rough: float = 0.55) -> None:
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*color, 1.0)
            if "Roughness" in bsdf.inputs:
                bsdf.inputs["Roughness"].default_value = rough
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def carve(host, oid: str, loc, size) -> None:
    cutter = create_box(f"_cut_{oid}", loc[0], loc[1], loc[2], size[0], size[1], size[2])
    boolean_difference(host, cutter, name=f"Carve_{oid}")


def room_empty(name: str, xyz) -> None:
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.30
    e.location = xyz
    e.hide_render = True  # never appear as black squares in jury renders
    bpy.context.collection.objects.link(e)


def build() -> dict:
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    rect = Rect2(X0, X1, Y0, Y1)
    inner = rect.inset(WALL_EXT)
    report = {"mechanisms": [], "fails": []}

    # Ground context (named, not orphan chaos)
    ground = create_box("GroundPlane", 0.0, 0.0, -0.05, 18.0, 14.0, 0.10)
    assign_mat(ground, "MatGround", (0.42, 0.45, 0.40), 0.9)

    # Inset slabs — WHY: outer coplanar slab+wall faces z-fight → black bands
    l0 = create_box(
        "L0_FloorSlab",
        0.0,
        0.0,
        SLAB_T / 2.0,
        inner.width(),
        inner.depth(),
        SLAB_T,
    )
    assign_mat(l0, "MatFloor", (0.72, 0.68, 0.58), 0.65)
    l1 = create_box(
        "L1_FloorSlab",
        0.0,
        0.0,
        L1_Z + SLAB_T / 2.0,
        inner.width(),
        inner.depth(),
        SLAB_T,
    )
    assign_mat(l1, "MatFloor", (0.72, 0.68, 0.58), 0.65)
    report["mechanisms"].append("inset_slabs_no_exterior_edge_band")

    # ONE continuous exterior shell both stories — WHY: stacked shells share a mid seam
    shell = build_rect_wall_shell(
        "WallShell_Exterior",
        rect,
        z0=0.0,
        z1=WALL_H_TOTAL,
        thickness=WALL_EXT,
    )
    assign_mat(shell, "MatWall", (0.90, 0.88, 0.84), 0.5)
    report["mechanisms"].append("single_continuous_facade_shell")

    # Interior partitions — STORY-SCOPED; bear on slab TOP (W5).
    ov = WALL_EXT * 0.55
    stair_wall_cx = STAIR_LEFT - WALL_INT / 2.0 - 0.02
    z0_l0 = SLAB_T - 0.01
    z0_l1 = L1_Z + SLAB_T - 0.01

    specs = [
        ("L0_PartEW", WEST_INNER, 0.0, stair_wall_cx, 0.0, z0_l0, FTF),
        ("L0_PartNS", 0.0, WALL_INT / 2.0, 0.0, NORTH_INNER, z0_l0, FTF),
        ("L0_PartStairW", stair_wall_cx, SOUTH_INNER + 0.05, stair_wall_cx, LANDING_Y0 - 0.08, z0_l0, FTF),
        ("L0_PartWC_W", 0.25, SOUTH_INNER, 0.25, -0.45, z0_l0, FTF),
        ("L0_PartWC_N", 0.25, -0.45, 2.35, -0.45, z0_l0, FTF),
        ("L1_PartEW_N", WEST_INNER, CORR_N, stair_wall_cx, CORR_N, z0_l1, WALL_H_TOTAL),
        ("L1_PartEW_S", WEST_INNER, CORR_S, stair_wall_cx, CORR_S, z0_l1, WALL_H_TOTAL),
        ("L1_PartNS_N", 0.0, CORR_N + WALL_INT / 2.0, 0.0, NORTH_INNER, z0_l1, WALL_H_TOTAL),
        ("L1_PartNS_S", 0.0, SOUTH_INNER, 0.0, CORR_S - WALL_INT / 2.0, z0_l1, WALL_H_TOTAL),
        ("L1_PartStairW", stair_wall_cx, SOUTH_INNER + 0.05, stair_wall_cx, LANDING_Y0 - 0.10, z0_l1, WALL_H_TOTAL),
    ]
    for name, x0, y0, x1, y1, z0, z1 in specs:
        p = build_partition(
            name,
            x0=x0,
            y0=y0,
            x1=x1,
            y1=y1,
            thickness=WALL_INT,
            z0=z0,
            z1=z1,
            end_overlap=0.03 if "Stair" not in name and "WC" not in name else 0.02,
        )
        assign_mat(p, "MatWallInt", (0.93, 0.91, 0.87), 0.55)
    report["mechanisms"].append("story_scoped_partitions_bear_on_slab_top")
    wc_x0 = 0.25

    # Roof sits on shell top
    roof = create_box("Roof", 0.0, 0.0, ROOF_Z + 0.08, rect.width() + 0.35, rect.depth() + 0.35, 0.16)
    assign_mat(roof, "MatRoof", (0.38, 0.24, 0.18), 0.7)

    # Stair
    create_stair_flight(
        bpy,
        {
            "name": "MainStair",
            "location": [STAIR_X, STAIR_Y0, FLOOR_TOP],
            "direction": "+Y",
            "rise": RISE,
            "going": GOING,
            "riser_count": RISERS,
            "width": WIDTH,
            "with_handrail": True,
            "with_stringers": False,
            "with_landing": True,
            "landing_depth": LANDING_D,
            "nosing": NOSING,
        },
    )
    report["mechanisms"].append("stair_clear_approach_ge_1_25")

    # Well carve RUN ONLY — WHY: carving over landing voids the floor that supports پاگرد
    well_y0 = STAIR_Y0 - 0.10
    well_y1 = LANDING_Y0 + 0.05  # stop before landing body
    well_cy = 0.5 * (well_y0 + well_y1)
    well_sy = well_y1 - well_y0
    carve(
        l1,
        "OpeningStairWell",
        [STAIR_X, well_cy, L1_Z + SLAB_T / 2.0],
        [WIDTH + 0.28, well_sy, SLAB_T + 0.22],
    )
    report["mechanisms"].append("well_carve_run_only_landing_in_floor")

    # Fenestration — cut through full exterior thickness; assembly at wall centerline
    def wall_center_y_south():
        return Y0 + WALL_EXT / 2.0

    def wall_center_y_north():
        return Y1 - WALL_EXT / 2.0

    def wall_center_x_west():
        return X0 + WALL_EXT / 2.0

    door_cut_d = WALL_EXT + 0.02  # slight overcut only — large overcut = dark reveal (Attempt 2)
    # Entry
    entry_loc = [-1.5, wall_center_y_south(), 1.15]
    carve(shell, "OpeningEntry", entry_loc, [1.00, door_cut_d, 2.20])
    create_door_assembly(
        bpy,
        {
            "name": "Door_Entry",
            "location": entry_loc,
            "width": 0.90,
            "height": 2.10,
            "facing": "+Y",
            "glazed": True,
            "frame_depth": WALL_EXT,
        },
    )
    # Interior doors
    p_ns = bpy.data.objects["L0_PartNS"]
    p_ew = bpy.data.objects["L0_PartEW"]
    p_wc = bpy.data.objects["L0_PartWC_W"]
    p1n = bpy.data.objects["L1_PartEW_N"]
    p1s = bpy.data.objects["L1_PartEW_S"]
    for host, oid, dname, loc, w, h, facing in [
        (p_ns, "OpLK", "Door_LivingKitchen", [0.0, 2.0, 1.15], 0.90, 2.10, "+X"),
        (p_ew, "OpHL", "Door_HallLiving", [-2.5, 0.0, 1.15], 0.90, 2.10, "+Y"),
        (p_wc, "OpWC", "Door_WC", [wc_x0, -2.0, 1.15], 0.80, 2.10, "+X"),
        (p1n, "OpB1", "Door_Bed1", [-2.5, CORR_N, L1_Z + 1.15], 0.90, 2.10, "+Y"),
        (p1n, "OpB2", "Door_Bed2", [1.6, CORR_N, L1_Z + 1.15], 0.90, 2.10, "+Y"),
        (p1s, "OpB3", "Door_Bed3", [-2.5, CORR_S, L1_Z + 1.15], 0.90, 2.10, "-Y"),
        (p1s, "OpBath", "Door_Bath", [1.6, CORR_S, L1_Z + 1.15], 0.80, 2.10, "-Y"),
    ]:
        depth = WALL_INT + 0.06
        size = (w + 0.08, depth, h + 0.08) if facing in ("+Y", "-Y") else (depth, w + 0.08, h + 0.08)
        carve(host, oid, loc, size)
        create_door_assembly(
            bpy,
            {
                "name": dname,
                "location": loc,
                "width": w,
                "height": h,
                "facing": facing,
                "glazed": False,
                "frame_depth": WALL_INT,
            },
        )

    for oid, wname, loc, w, h, facing in [
        ("WinL", "Win_Living", [wall_center_x_west(), 2.0, 1.55], 1.60, 1.35, "+X"),
        ("WinK", "Win_Kitchen", [1.5, wall_center_y_north(), 1.55], 1.40, 1.30, "-Y"),
        ("WinWC", "Win_WC", [1.2, wall_center_y_south(), 1.50], 0.70, 0.85, "+Y"),
        ("WinB1", "Win_Bed1", [-2.5, wall_center_y_north(), L1_Z + 1.55], 1.40, 1.30, "-Y"),
        ("WinB2", "Win_Bed2", [1.7, wall_center_y_north(), L1_Z + 1.55], 1.40, 1.30, "-Y"),
        ("WinB3", "Win_Bed3", [wall_center_x_west(), -2.2, L1_Z + 1.55], 1.40, 1.30, "+X"),
        ("WinBath", "Win_Bath", [1.5, wall_center_y_south(), L1_Z + 1.50], 0.80, 0.95, "+Y"),
    ]:
        depth = WALL_EXT + 0.02
        size = (w + 0.04, depth, h + 0.04) if facing in ("+Y", "-Y") else (depth, w + 0.04, h + 0.04)
        carve(shell, oid, loc, size)
        create_window_assembly(
            bpy,
            {
                "name": wname,
                "location": loc,
                "width": w,
                "height": h,
                "facing": facing,
                "frame_depth": WALL_EXT,
            },
        )
    report["mechanisms"].append("openings_through_full_wall_thickness")

    for n, xyz in [
        ("Room_Living", (-2.4, 2.0, 0.15)),
        ("Room_Kitchen", (1.6, 2.0, 0.15)),
        ("Room_Entry", (-2.0, -2.0, 0.15)),
        ("Room_WC", (1.2, -2.0, 0.15)),
        ("Room_Bed1", (-2.4, 2.2, 3.15)),
        ("Room_Bed2", (1.6, 2.2, 3.15)),
        ("Room_Bed3", (-2.4, -2.2, 3.15)),
        ("Room_Bath", (1.6, -2.2, 3.15)),
        ("Room_Corridor", (-0.4, -0.1, 3.15)),
        ("StairEntry_Arrow", (STAIR_X, STAIR_Y0 - CLEAR / 2.0, 0.20)),
    ]:
        room_empty(n, xyz)

    report["stair"] = {
        "origin": [STAIR_X, STAIR_Y0, FLOOR_TOP],
        "clear_m": CLEAR,
        "landing_y0": LANDING_Y0,
        "landing_y1": LANDING_Y1,
        "risers": RISERS,
        "rise": RISE,
    }
    return report


def look_at(cam, eye, target) -> None:
    cam.location = Vector(eye)
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()


def image_stats(path: str) -> tuple[float, float]:
    try:
        import struct
        import zlib

        with open(path, "rb") as f:
            data = f.read()
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            return 0.0, 0.0
        pos = 8
        width = height = color_type = 0
        idat = b""
        while pos + 8 <= len(data):
            length = struct.unpack(">I", data[pos : pos + 4])[0]
            ctype = data[pos + 4 : pos + 8]
            chunk = data[pos + 8 : pos + 8 + length]
            pos += 12 + length
            if ctype == b"IHDR":
                width, height, _bd, color_type = struct.unpack(">IIBB", chunk[:10])
            elif ctype == b"IDAT":
                idat += chunk
            elif ctype == b"IEND":
                break
        if not idat or width == 0:
            return 0.0, 0.0
        raw = zlib.decompress(idat)
        bpp = {0: 1, 2: 3, 4: 2, 6: 4}.get(color_type, 3)
        stride = 1 + width * bpp
        vals = []
        for y in range(0, height, max(1, height // 48)):
            row = raw[y * stride + 1 : (y + 1) * stride]
            for x in range(0, len(row) - bpp + 1, bpp * 6):
                if bpp >= 3:
                    r, g, b = row[x], row[x + 1], row[x + 2]
                    vals.append((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0)
                else:
                    vals.append(row[x] / 255.0)
        if len(vals) < 10:
            return 0.0, 0.0
        mean = sum(vals) / len(vals)
        var = sum((v - mean) ** 2 for v in vals) / len(vals)
        return mean, math.sqrt(var)
    except Exception:
        return 0.0, 0.0


def setup_render(out_dir: Path):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 700
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (0.62, 0.66, 0.70, 1.0)
    bg.inputs[1].default_value = 1.35
    out_n = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs[0], out_n.inputs[0])
    sun = bpy.data.objects.get("Sun")
    if sun is None:
        bpy.ops.object.light_add(type="SUN", location=(10, -8, 16))
        sun = bpy.context.active_object
        sun.name = "Sun"
    sun.data.energy = 4.5
    sun.rotation_euler = (0.85, 0.15, 0.55)
    fill = bpy.data.objects.get("Fill")
    if fill is None:
        bpy.ops.object.light_add(type="AREA", location=(0, -1, 8))
        fill = bpy.context.active_object
        fill.name = "Fill"
    fill.data.energy = 350
    fill.data.size = 12
    # Stair-well fill — WHY: unlit well reads as black void; landing looks floating (Attempt 1)
    well = bpy.data.objects.get("WellFill")
    if well is None:
        bpy.ops.object.light_add(type="AREA", location=(STAIR_X, 0.5 * (STAIR_Y0 + LANDING_Y0), L1_Z + 0.4))
        well = bpy.context.active_object
        well.name = "WellFill"
    well.data.energy = 280
    well.data.size = 2.5
    well.rotation_euler = (0.0, 0.0, 0.0)
    # Hide all empties from render
    for obj in bpy.data.objects:
        if obj.type == "EMPTY":
            obj.hide_render = True
    cam = bpy.data.objects.get("JuryCam")
    if cam is None:
        data = bpy.data.cameras.new("JuryCam")
        cam = bpy.data.objects.new("JuryCam", data)
        bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 32
    cam.data.clip_start = 0.05
    cam.data.clip_end = 200.0
    out_dir.mkdir(parents=True, exist_ok=True)
    return cam


def run_qa(out_dir: Path, run_id: str, plan: dict, blend_path: str | None = None) -> dict:
    fails: list[str] = []
    info: dict = {"run_id": run_id, "fails": fails, "_blend_reload": blend_path}
    shell = bpy.data.objects.get("WallShell_Exterior")
    if shell is None:
        fails.append("missing_exterior_shell")
        info["ok"] = False
        return info
    a = object_aabb(shell)
    plan_r = Rect2(plan["footprint"]["x0"], plan["footprint"]["x1"], plan["footprint"]["y0"], plan["footprint"]["y1"])
    fp = footprint_delta(a, plan_r, tol_m=0.01)
    info["footprint_audit"] = fp
    if not fp["ok"]:
        fails.append("plan_mesh_tol")

    beds = [n for n in ("Room_Bed1", "Room_Bed2", "Room_Bed3") if bpy.data.objects.get(n)]
    info["bedrooms"] = beds
    if len(beds) != 3:
        fails.append(f"beds={len(beds)}")

    treads = []
    for i in range(1, 40):
        t = bpy.data.objects.get(f"MainStair_Tread_{i:02d}")
        if not t:
            break
        treads.append(t)
    landing = bpy.data.objects.get("MainStair_Landing")
    info["tread_count"] = len(treads)
    info["has_landing"] = landing is not None
    info["has_handrail"] = bpy.data.objects.get("MainStair_Handrail") is not None
    if len(treads) < 12:
        fails.append("few_treads")
    if landing is None:
        fails.append("no_landing")

    if treads:
        a1 = object_aabb(treads[0])
        clear_meas = a1.ymin - SOUTH_INNER
        info["approach_clear_m"] = round(clear_meas, 3)
        if clear_meas < CLEAR - 0.03:
            fails.append(f"approach_short:{clear_meas:.3f}")
        path = sample_polyline(
            [(STAIR_X, a1.ymin - CLEAR + 0.2), (STAIR_X, a1.ymin - 0.05)],
            z=1.0,
            step=0.15,
        )
        blockers = []
        for name in ("L0_PartEW", "L0_PartNS", "L0_PartWC_W", "L0_PartWC_N", "L0_PartStairW"):
            obj = bpy.data.objects.get(name)
            if not obj:
                continue
            wa_ = object_aabb(obj)
            for x, y, z in path:
                if wa_.xmin <= x <= wa_.xmax and wa_.ymin <= y <= wa_.ymax and wa_.zmin <= z <= wa_.zmax:
                    blockers.append(name)
                    break
        info["approach_blockers"] = blockers
        if blockers:
            fails.append("approach_blocked")
        if landing:
            land = object_aabb(landing)
            l1 = bpy.data.objects.get("L1_FloorSlab")
            if l1:
                dz = abs(land.zmax - object_aabb(l1).zmax)
                info["landing_l1_dz"] = round(dz, 4)
                if dz > 0.10:
                    fails.append(f"landing_not_flush:{dz:.3f}")
                la, sa = land, object_aabb(l1)
                ox = min(la.xmax, sa.xmax) - max(la.xmin, sa.xmin)
                oy = min(la.ymax, sa.ymax) - max(la.ymin, sa.ymin)
                info["landing_floor_overlap"] = {"ox": round(ox, 3), "oy": round(oy, 3)}
                if ox < 0.3 or oy < 0.3:
                    fails.append("landing_not_supported_by_floor")

    bad = [
        o.name
        for o in bpy.data.objects
        if o.type == "MESH"
        and (abs(o.scale.x - 1) > 1e-3 or abs(o.scale.y - 1) > 1e-3 or abs(o.scale.z - 1) > 1e-3)
    ]
    if bad:
        fails.append("scale:" + ",".join(bad[:8]))

    if bpy.data.objects.get("Door_Entry_FrameLeft") is None and bpy.data.objects.get("Door_Entry_FrameRight") is None:
        fails.append("no_entry_door")

    cam = setup_render(out_dir)
    roof = bpy.data.objects.get("Roof")
    # top_plan LAST so section-cut does not poison other views
    views = {
        "exterior_sw": {"eye": (-10.5, -9.0, 5.0), "target": (0, 0, 2.8), "hide_roof": False},
        "exterior_ne": {"eye": (10.0, 9.0, 5.2), "target": (0, 0, 2.8), "hide_roof": False},
        "corner_sw_close": {"eye": (-6.4, -5.6, 1.65), "target": (-5.0, -4.0, 1.4), "hide_roof": False},
        "stair_approach": {"eye": (STAIR_X, STAIR_Y0 - 1.0, 1.55), "target": (STAIR_X, STAIR_Y0 + 2.5, 2.4), "hide_roof": True},
        "stair_destination": {
            "eye": (STAIR_X - 0.35, LANDING_Y0 + 0.55, L1_Z + 1.55),
            "target": (STAIR_X, STAIR_Y0 + TOTAL_RUN * 0.45, L1_Z - 0.8),
            "hide_roof": True,
        },
        "top_plan": {"eye": (0.0, 0.0, 15.5), "target": (0.0, 0.0, L1_Z + 0.5), "hide_roof": True},
    }
    if treads:
        a1 = object_aabb(treads[0])
        cx = 0.5 * (a1.xmin + a1.xmax)
        eye_y = max(a1.ymin - 1.0, SOUTH_INNER + 0.30)
        views["stair_approach"]["eye"] = (cx, eye_y, 1.55)
        views["stair_approach"]["target"] = (cx, a1.ymin + 2.2, a1.zmax + 1.0)
        if landing:
            land = object_aabb(landing)
            mid_run_y = STAIR_Y0 + TOTAL_RUN * 0.4
            views["stair_destination"]["eye"] = (
                STAIR_X - 0.4,
                min(land.ymax - 0.25, LANDING_Y0 + LANDING_D * 0.55),
                L1_Z + 1.55,
            )
            views["stair_destination"]["target"] = (STAIR_X, mid_run_y, L1_Z - 0.9)

    renders = {}
    luma = {}
    stds = {}
    scene = bpy.context.scene

    def set_hide(prefixes: tuple[str, ...], hide: bool) -> None:
        for obj in bpy.data.objects:
            if any(obj.name.startswith(p) for p in prefixes):
                obj.hide_render = hide

    def plan_section_cut(cut_z: float) -> None:
        """W9: horizontal section — remove mesh above cut_z."""
        targets = [
            o
            for o in list(bpy.data.objects)
            if o.type == "MESH"
            and not o.name.startswith("_")
            and o.name not in ("GroundPlane", "Sun", "Fill", "WellFill", "JuryCam")
            and "Light" not in o.name
            and "Camera" not in o.name
        ]
        for obj in targets:
            cutter = create_box(f"_PlanCut_{obj.name[:20]}", 0.0, 0.0, cut_z + 6.0, 40.0, 40.0, 12.0)
            try:
                boolean_difference(obj, cutter, name="PlanSection")
            except Exception:
                c = bpy.data.objects.get(f"_PlanCut_{obj.name[:20]}")
                if c:
                    bpy.data.objects.remove(c, do_unlink=True)

    for name, cfg in views.items():
        if roof:
            roof.hide_render = bool(cfg["hide_roof"])
        if name == "top_plan":
            plan_section_cut(L1_Z + SLAB_T + 1.15)
            set_hide(("MainStair_Handrail", "MainStair_Baluster", "MainStair_Post", "WellFill"), True)
            # W10: hide ALL fenestration assemblies — openings already in wall mesh
            for obj in bpy.data.objects:
                if obj.type == "MESH" and (obj.name.startswith("Door_") or obj.name.startswith("Win_")):
                    obj.hide_render = True
        look_at(cam, cfg["eye"], cfg["target"])
        if name == "top_plan":
            cam.data.type = "ORTHO"
            cam.data.ortho_scale = 14.0
        else:
            cam.data.type = "PERSP"
            cam.data.lens = 32
        path = str((out_dir / f"{run_id}_{name}.png").resolve()).replace("\\", "/")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        if roof:
            roof.hide_render = False
        if not os.path.isfile(path):
            fails.append(f"missing:{name}")
            continue
        mean, std = image_stats(path)
        renders[name] = path
        luma[name] = round(mean, 3)
        stds[name] = round(std, 3)
        if os.path.getsize(path) < 12000:
            fails.append(f"tiny:{name}")
        if mean < 0.05:
            fails.append(f"black:{name}")
        if std < 0.035:
            fails.append(f"uniform:{name}")

    info["renders"] = renders
    info["render_mean_luma"] = luma
    info["render_stddev"] = stds
    info["ok"] = len(fails) == 0
    return info


def main() -> None:
    adir = attempt_dir()
    out = adir / "output"
    qa = out / "visual_qa"
    qa.mkdir(parents=True, exist_ok=True)
    plan_path = adir / "plan.json"
    plan = json.loads(plan_path.read_text(encoding="utf-8"))

    build_report = build()
    blend = out / "jury_villa.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))

    results = []
    for run_id in ("run1", "run2"):
        bpy.ops.wm.open_mainfile(filepath=str(blend))
        info = run_qa(qa, run_id, plan, blend_path=str(blend))
        info["blend"] = str(blend)
        (qa / f"{run_id}_report.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
        results.append(info)

    summary = aq.build_qa_summary(
        geometric_ok=all(r.get("ok") for r in results),
        fails=[f for r in results for f in (r.get("fails") or [])],
        camera_cheats=[],
        human_png_checked=False,
        extra={
            "attempt_dir": str(adir),
            "blend": str(blend),
            "build": build_report,
            "results": results,
            "human_pending": True,
            "all_ok_geometric": all(r.get("ok") for r in results),
        },
    )
    (qa / "qa_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        "JURY_ATTEMPT="
        + json.dumps(
            {
                "geometric_ok": summary["geometric_ok"],
                "status": summary["status"],
                "architect_pass": summary["architect_pass"],
                "blend": str(blend),
                "fails": [r.get("fails") for r in results],
            }
        )
    )


if __name__ == "__main__":
    main()
