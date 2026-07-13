#!/usr/bin/env python3
"""Visual QA for 2-story 3BR villa — inventory, stair approach, fenestration, bedrooms.

Usage:
  python scripts/visual_qa_villa.py [--blend PATH] [--plan PATH] [--out DIR] [--runs N]

Exit 0 only if geometric asserts pass AND ≥4 PNGs × N runs are non-trivial.

EP-002: geometric green ≠ architect_pass. Proof cameras must not hide space-defining
walls. ``all_ok`` / exit 0 still mean geometric gate only unless --architect-pass
(requires human PNG self-check flag).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from integrations.blender.architect_qa import (  # noqa: E402
    build_qa_summary,
    camera_cheat_flags,
)
from integrations.blender.dimension_audit import build_dimension_audit_report  # noqa: E402
from integrations.blender.wall_continuity import Aabb3  # noqa: E402
DEFAULT_BLEND = ROOT / "experiments/villa-2story-3bed-2026-07-13/output/villa_2story_3bed.blend"
DEFAULT_PLAN = ROOT / "experiments/villa-2story-3bed-2026-07-13/plan.json"
DEFAULT_OUT = ROOT / "experiments/villa-2story-3bed-2026-07-13/output/visual_qa"

PNG_MIN_BYTES = 12_000
PNG_MIN_STDDEV = 0.04
APPROACH_DEPTH = 1.10
CLEAR_WIDTH_MIN = 1.10

BLENDER_SCRIPT = r'''
import bpy
import json
import math
import os
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv
args = argv[argv.index("--") + 1 :] if "--" in argv else []
out_dir = args[args.index("--out") + 1] if "--out" in args else "."
out_dir = os.path.abspath(out_dir)
run_id = args[args.index("--run-id") + 1] if "--run-id" in args else "run"
plan_path = args[args.index("--plan") + 1] if "--plan" in args else ""

PNG_MIN_BYTES = 12000
PNG_MIN_STDDEV = 0.04
APPROACH_DEPTH = 1.10
CLEAR_WIDTH_MIN = 1.10
LANDING_Z_TOL = 0.08

with open(plan_path, encoding="utf-8") as f:
    plan = json.load(f)

structural = set(plan.get("inventory_structural", []))
rooms = set(plan.get("inventory_room_empties", []))
prefixes = list(plan.get("inventory_prefixes", []))
forbidden = list(plan.get("forbidden_patterns", []))

IGNORE_PREFIXES = (
    "VisualQA_", "QA_", "Camera", "Light", "Sun", "Lamp", "Area",
    "Viewer", "_",
)


def aabb(obj):
    cs = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return dict(
        xmin=min(c.x for c in cs), xmax=max(c.x for c in cs),
        ymin=min(c.y for c in cs), ymax=max(c.y for c in cs),
        zmin=min(c.z for c in cs), zmax=max(c.z for c in cs),
    )


def overlaps(a, b, eps=0.005):
    return not (
        a["xmax"] <= b["xmin"] + eps or a["xmin"] >= b["xmax"] - eps or
        a["ymax"] <= b["ymin"] + eps or a["ymin"] >= b["ymax"] - eps or
        a["zmax"] <= b["zmin"] + eps or a["zmin"] >= b["zmax"] - eps
    )


def bvh_of(obj, depsgraph):
    ev = obj.evaluated_get(depsgraph)
    mesh = ev.to_mesh()
    try:
        verts = [ev.matrix_world @ v.co for v in mesh.vertices]
        polys = [p.vertices[:] for p in mesh.polygons]
        if not polys:
            return None
        return BVHTree.FromPolygons([tuple(v) for v in verts], polys)
    finally:
        ev.to_mesh_clear()


def allowed(name):
    if name in structural or name in rooms:
        return True
    if name.startswith("Opening"):
        return True
    for p in prefixes:
        if name.startswith(p):
            return True
    for ign in IGNORE_PREFIXES:
        if name.startswith(ign) or name == ign.rstrip("_"):
            return True
    if name in ("Camera", "Light", "Sun"):
        return True
    return False


def look_at(cam, eye, target):
    cam.location = Vector(eye)
    direction = Vector(target) - Vector(eye)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def ensure_cam():
    cam = bpy.data.objects.get("VisualQA_Cam")
    if cam is None:
        data = bpy.data.cameras.new("VisualQA_Cam")
        cam = bpy.data.objects.new("VisualQA_Cam", data)
        bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.data.lens = 28
    cam.data.clip_start = 0.05
    cam.data.clip_end = 200.0
    return cam


def setup_render():
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE", "BLENDER_WORKBENCH", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except TypeError:
            continue
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    if scene.render.engine == "BLENDER_WORKBENCH":
        sh = scene.display.shading
        sh.light = "STUDIO"
        sh.color_type = "OBJECT"
        sh.show_shadows = True
        import random
        rng = random.Random(42)
        for obj in bpy.data.objects:
            if obj.type != "MESH":
                continue
            n = obj.name
            if "Tread" in n or "Landing" in n:
                obj.color = (0.55, 0.38, 0.22, 1.0)
            elif "Riser" in n:
                obj.color = (0.75, 0.72, 0.65, 1.0)
            elif "Handrail" in n or "Baluster" in n:
                obj.color = (0.15, 0.15, 0.18, 1.0)
            elif "Floor" in n or "Slab" in n:
                obj.color = (0.62, 0.62, 0.60, 1.0)
            elif "Wall" in n or "Roof" in n:
                obj.color = (0.78, 0.78, 0.76, 1.0)
            elif n.startswith("Door_") or n.startswith("Win_"):
                obj.color = (0.45, 0.55, 0.70, 1.0)
            else:
                obj.color = (0.5 + 0.2 * rng.random(), 0.5, 0.5, 1.0)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.55, 0.60, 0.66, 1.0)
        bg.inputs[1].default_value = 1.2
    if "QA_Sun" not in bpy.data.objects:
        light_data = bpy.data.lights.new("QA_Sun", type="SUN")
        light_data.energy = 4.0
        sun = bpy.data.objects.new("QA_Sun", light_data)
        bpy.context.collection.objects.link(sun)
        sun.rotation_euler = (math.radians(50), math.radians(5), math.radians(35))


def hide_for_view(names, hide):
    for n in names:
        o = bpy.data.objects.get(n)
        if o:
            o.hide_render = hide
            o.hide_viewport = hide


def image_stddev(path):
    try:
        img = bpy.data.images.load(path)
    except Exception:
        return 0.0
    try:
        px = list(img.pixels)
        if not px:
            return 0.0
        step = 32 * 4
        vals = px[0:len(px):step]
        if len(vals) < 8:
            vals = px
        mean = sum(vals) / len(vals)
        var = sum((v - mean) ** 2 for v in vals) / len(vals)
        return var ** 0.5
    finally:
        bpy.data.images.remove(img)


fails = []
info = {"run_id": run_id}

# --- Inventory / orphans ---
orphans = []
forbidden_hits = []
slab_like = []
for obj in bpy.data.objects:
    n = obj.name
    for fp in forbidden:
        if fp in n:
            forbidden_hits.append(n)
    if obj.type == "MESH":
        if "Floor" in n or "Slab" in n:
            if "Opening" not in n:
                slab_like.append(n)
        if not allowed(n):
            orphans.append(n)
    elif obj.type == "EMPTY":
        if n.startswith("Room_") and n not in rooms:
            orphans.append(n)
        elif not allowed(n) and not n.startswith("Opening"):
            # Opening empties from carve are OK even if not listed
            if not n.startswith("Opening"):
                orphans.append(n)

info["orphans"] = orphans
info["forbidden_hits"] = forbidden_hits
info["slab_like"] = slab_like
if orphans:
    fails.append("orphan_objects:" + ",".join(orphans[:20]))
if forbidden_hits:
    fails.append("forbidden_extra_volumes:" + ",".join(forbidden_hits[:20]))

# Exactly one L0 and one L1 structural slab (+ optional well is Empty)
l0_slabs = [n for n in slab_like if n.startswith("L0_") or n in ("GroundSlab", "SlabFloor")]
l1_slabs = [n for n in slab_like if n.startswith("L1_")]
info["l0_slabs"] = l0_slabs
info["l1_slabs"] = l1_slabs
if len(l0_slabs) != 1:
    fails.append(f"l0_slab_count={len(l0_slabs)}")
if len(l1_slabs) != 1:
    fails.append(f"l1_slab_count={len(l1_slabs)}")

# EP-003: publish L0 slab world AABB for plan↔mesh audit on the host.
info["slab_aabbs"] = {}
for sn in (l0_slabs + l1_slabs):
    so = bpy.data.objects.get(sn)
    if so is not None:
        info["slab_aabbs"][sn] = aabb(so)

# Bedrooms
beds = [n for n in rooms if n.startswith("Room_Bed")]
bed_present = [n for n in beds if bpy.data.objects.get(n) is not None]
info["bedrooms_expected"] = sorted(beds)
info["bedrooms_present"] = sorted(bed_present)
if len(bed_present) != 3:
    fails.append(f"bedroom_count={len(bed_present)}")

# Fenestration on exterior
ext_door = bpy.data.objects.get("Door_Entry_FrameLeft") or bpy.data.objects.get("Door_Entry_FrameRight")
ext_wins = [n for n in ("Win_Living_GlassOuter", "Win_Kitchen_GlassOuter", "Win_Bed1_GlassOuter", "Win_Bed2_GlassOuter", "Win_Bed3_GlassOuter") if bpy.data.objects.get(n)]
info["entry_door_present"] = ext_door is not None
info["exterior_windows_present"] = ext_wins
if ext_door is None:
    fails.append("missing_entry_door_assembly")
if len(ext_wins) < 3:
    fails.append(f"too_few_exterior_windows={len(ext_wins)}")

# Stair approach / blocking
prefix = "MainStair"
treads = []
for i in range(1, 40):
    t = bpy.data.objects.get(f"{prefix}_Tread_{i:02d}")
    if not t:
        break
    treads.append(t)
landing = bpy.data.objects.get(f"{prefix}_Landing")
handrail = bpy.data.objects.get(f"{prefix}_Handrail")
info["tread_count"] = len(treads)
info["has_landing"] = landing is not None
info["has_handrail"] = handrail is not None
if len(treads) < 10:
    fails.append("too_few_treads")
if landing is None:
    fails.append("missing_landing")
if handrail is None:
    fails.append("missing_handrail")

deps = bpy.context.evaluated_depsgraph_get()
if treads:
    a1 = aabb(treads[0])
    a2 = aabb(treads[1]) if len(treads) > 1 else a1
    top = aabb(treads[-1])
    approach = dict(
        xmin=a1["xmin"] + 0.04,
        xmax=a1["xmax"] - 0.04,
        ymin=a1["ymin"] - APPROACH_DEPTH,
        ymax=a1["ymin"] - 0.03,
        zmin=max(0.0, a1["zmin"] - 0.02),
        zmax=a1["zmax"] + 1.90,
    )
    first2 = dict(
        xmin=min(a1["xmin"], a2["xmin"]) + 0.03,
        xmax=max(a1["xmax"], a2["xmax"]) - 0.03,
        ymin=min(a1["ymin"], a2["ymin"]),
        ymax=max(a1["ymax"], a2["ymax"]),
        zmin=min(a1["zmin"], a2["zmin"]),
        zmax=max(a1["zmax"], a2["zmax"]) + 1.90,
    )
    walls = [o for o in bpy.data.objects if o.type == "MESH" and "Wall" in o.name]
    approach_hits = []
    first2_hits = []
    for w in walls:
        wa = aabb(w)
        if overlaps(approach, wa):
            if wa["zmax"] <= approach["zmin"] + 0.25 and wa["zmin"] < 0.3:
                continue
            approach_hits.append(w.name)
        if overlaps(first2, wa):
            if wa["zmax"] <= first2["zmin"] + 0.05:
                continue
            first2_hits.append(w.name)
    info["approach_wall_hits"] = approach_hits
    info["first2_aabb_wall_hits"] = first2_hits
    if approach_hits:
        fails.append("approach_blocked_by:" + ",".join(approach_hits))
    if first2_hits:
        fails.append("first2_treads_aabb_blocked_by:" + ",".join(first2_hits))

    mesh_hits = []
    trees = [bvh_of(t, deps) for t in treads[:2]]
    for w in walls:
        tw = bvh_of(w, deps)
        if tw is None:
            continue
        for i, tr in enumerate(trees):
            if tr is not None and tw.overlap(tr):
                mesh_hits.append(f"{w.name}x{treads[i].name}")
    info["wall_tread_mesh_hits"] = mesh_hits
    if mesh_hits:
        fails.append("bvh_block_first2:" + ",".join(mesh_hits))

    if (a1["xmax"] - a1["xmin"]) < CLEAR_WIDTH_MIN - 0.02:
        fails.append(f"clear_width_too_small={(a1['xmax']-a1['xmin']):.3f}")

    if landing:
        land = aabb(landing)
        l1 = bpy.data.objects.get("L1_FloorSlab")
        if l1:
            mz = aabb(l1)["zmax"]
            if abs(land["zmax"] - mz) > LANDING_Z_TOL:
                fails.append(f"landing_not_flush_with_l1_dz={abs(land['zmax']-mz):.4f}")

    if not all(aabb(treads[i])["zmax"] < aabb(treads[i + 1])["zmax"] for i in range(len(treads) - 1)):
        fails.append("treads_not_ascending")

# Non-uniform scale
bad_scale = []
for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    s = obj.scale
    if abs(s.x - 1.0) > 1e-3 or abs(s.y - 1.0) > 1e-3 or abs(s.z - 1.0) > 1e-3:
        bad_scale.append(obj.name)
info["nonuniform_scale"] = bad_scale
if bad_scale:
    fails.append("nonuniform_scale:" + ",".join(bad_scale[:15]))

# --- Renders ---
os.makedirs(out_dir, exist_ok=True)
setup_render()
cam = ensure_cam()

# EP-002: never hide space-defining walls on stair_approach / circulation proof.
# Roof hide on upper_top is plan hygiene only (ALLOWED).
hide_always = []
views = {
    "exterior_sw": {
        "eye": (-9.5, -8.5, 4.5),
        "target": (0.0, 0.0, 2.5),
        "hide": hide_always,
        "view_kind": "exterior",
    },
    "exterior_ne": {
        "eye": (9.5, 8.5, 5.0),
        "target": (0.0, 0.0, 2.8),
        "hide": hide_always,
        "view_kind": "exterior",
    },
    "stair_approach": {
        "eye": (4.2, -3.5, 1.55),
        "target": (4.2, -1.5, 1.8),
        # Camera stays inside clear volume — do NOT hide L0_WallSouth.
        "hide": hide_always + ["Roof"],
        "view_kind": "approach",
        "hide_stair_wall": False,
    },
    "upper_top": {
        "eye": (0.0, 0.0, 11.0),
        "target": (0.0, 0.05, 3.0),
        "hide": hide_always + ["Roof"],
        "view_kind": "plan",
    },
}
        # Fix stair camera using actual tread if present
        if treads:
            a1 = aabb(treads[0])
            cx = 0.5 * (a1["xmin"] + a1["xmax"])
            views["stair_approach"]["eye"] = (cx, a1["ymin"] - 1.4, 1.55)
            views["stair_approach"]["target"] = (cx, a1["ymin"] + 1.5, a1["zmax"] + 0.6)

render_paths = {}
render_sizes = {}
render_std = {}
scene = bpy.context.scene
for name, cfg in views.items():
    hide_for_view(cfg["hide"], True)
    look_at(cam, cfg["eye"], cfg["target"])
    path = os.path.join(out_dir, f"{run_id}_{name}.png")
    path = os.path.abspath(path).replace("\\", "/")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    hide_for_view(cfg["hide"], False)
    written = path
    if not os.path.isfile(written):
        for cand in (path + ".png", path.replace(".png", "0001.png")):
            if os.path.isfile(cand):
                written = cand
                break
    render_paths[name] = written
    try:
        render_sizes[name] = os.path.getsize(written)
    except OSError:
        render_sizes[name] = 0
    std = image_stddev(written) if render_sizes[name] > 0 else 0.0
    render_std[name] = round(std, 3)
    if render_sizes[name] < PNG_MIN_BYTES:
        fails.append(f"render_too_small:{name}:{render_sizes[name]}")
    if std < PNG_MIN_STDDEV:
        fails.append(f"render_blank_or_uniform:{name}:std={std:.3f}")

info["renders"] = render_paths
info["render_bytes"] = render_sizes
info["render_stddev"] = render_std
info["view_hide"] = {k: list(v.get("hide") or []) for k, v in views.items()}
info["view_kinds"] = {k: v.get("view_kind") for k, v in views.items()}
info["fails"] = fails
info["ok"] = len(fails) == 0

report_path = os.path.join(out_dir, f"{run_id}_report.json")
with open(report_path, "w", encoding="utf-8") as f:
    json.dump(info, f, indent=2)
    f.write("\n")
print("DAEDALUS_VISUAL_QA=" + json.dumps(info, separators=(",", ":")))
'''


def discover_blender() -> str | None:
    env = os.environ.get("DAEDALUS_BLENDER")
    if env and Path(env).is_file():
        return env
    which = shutil.which("blender")
    if which:
        return which
    p = Path(r"C:\Program Files\Blender Foundation\Blender 5.1\blender.exe")
    return str(p) if p.is_file() else None


def run_once(blender: str, blend: Path, plan: Path, out_dir: Path, run_id: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    script_path = out_dir / f"_qa_embedded_{run_id}.py"
    script_path.write_text(BLENDER_SCRIPT, encoding="utf-8")
    cmd = [
        blender,
        "--background",
        str(blend),
        "--python",
        str(script_path),
        "--",
        "--out",
        str(out_dir),
        "--run-id",
        run_id,
        "--plan",
        str(plan),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    payload = None
    marker = "DAEDALUS_VISUAL_QA="
    out = proc.stdout or ""
    if marker in out:
        raw = out.split(marker, 1)[1].strip()
        try:
            payload = json.loads(raw.splitlines()[0])
        except json.JSONDecodeError:
            decoder = json.JSONDecoder()
            payload, _ = decoder.raw_decode(raw)
    if payload is None:
        payload = {
            "ok": False,
            "fails": ["no_probe_output", f"exit={proc.returncode}"],
            "stderr_tail": (proc.stderr or "")[-2000:],
            "stdout_tail": (proc.stdout or "")[-2000:],
        }
    payload["blender_exit"] = proc.returncode
    payload["run_id"] = run_id
    payload["blend"] = str(blend)
    return payload


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--blend", type=Path, default=DEFAULT_BLEND)
    ap.add_argument("--plan", type=Path, default=DEFAULT_PLAN)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--runs", type=int, default=2)
    ap.add_argument(
        "--human-png-checked",
        action="store_true",
        help="Agent/human Read PNGs with image tool; required for architect_pass",
    )
    args = ap.parse_args()

    blender = discover_blender()
    if not blender:
        print("Blender not found", file=sys.stderr)
        return 2
    if not args.blend.is_file():
        print(f"Blend missing: {args.blend}", file=sys.stderr)
        return 2
    if not args.plan.is_file():
        print(f"Plan missing: {args.plan}", file=sys.stderr)
        return 2

    results = []
    geometric_ok = True
    for i in range(1, args.runs + 1):
        run_id = f"run{i}"
        payload = run_once(blender, args.blend, args.plan, args.out, run_id)
        results.append(payload)
        ok = bool(payload.get("ok"))
        geometric_ok = geometric_ok and ok
        print(f"{run_id}: geometric_ok={ok} fails={payload.get('fails')}")

    # Reconstruct view hide metadata from last successful payload when present.
    view_meta: dict = {}
    if results and isinstance(results[-1].get("view_hide"), dict):
        kinds = results[-1].get("view_kinds") or {}
        for name, hide in results[-1]["view_hide"].items():
            view_meta[name] = {
                "hide": hide,
                "view_kind": kinds.get(name),
                "hide_stair_wall": False,
            }
    cheats = camera_cheat_flags(view_meta) if view_meta else []
    # Hard-ban known historical cheat even if older blend scripts still emit it.
    for r in results:
        for hid in (r.get("view_hide") or {}).get("stair_approach", []):
            if "Wall" in str(hid) and "Roof" not in str(hid):
                cheats.append(f"hide_defining:stair_approach:{hid}")

    contract = build_qa_summary(
        geometric_ok=geometric_ok,
        fails=[f for r in results for f in (r.get("fails") or [])],
        camera_cheats=cheats,
        human_png_checked=bool(args.human_png_checked),
        extra={
            "generated_at": datetime.now(UTC).isoformat(),
            "blend": str(args.blend),
            "plan": str(args.plan),
            "runs": args.runs,
            "results": results,
        },
    )

    # EP-003 plan↔mesh audit when slab AABBs were published by the Blender probe.
    plan_doc = json.loads(args.plan.read_text(encoding="utf-8"))
    slab_aabbs = {}
    for r in results:
        slab_aabbs.update(r.get("slab_aabbs") or {})
    footprint_mesh = None
    for key in ("L0_FloorSlab", "GroundSlab", "SlabFloor"):
        if key in slab_aabbs:
            a = slab_aabbs[key]
            footprint_mesh = Aabb3(a["xmin"], a["xmax"], a["ymin"], a["ymax"], a["zmin"], a["zmax"])
            break
    if footprint_mesh is None and slab_aabbs:
        a = next(iter(slab_aabbs.values()))
        footprint_mesh = Aabb3(a["xmin"], a["xmax"], a["ymin"], a["ymax"], a["zmin"], a["zmax"])
    dim_report = build_dimension_audit_report(plan_doc, footprint_mesh=footprint_mesh)
    dim_path = args.out / "dimension_audit.json"
    dim_path.write_text(json.dumps(dim_report, indent=2) + "\n", encoding="utf-8")
    contract["dimension_audit_ok"] = dim_report.get("ok")
    contract["dimension_audit"] = dim_path.name
    if footprint_mesh is not None and not dim_report.get("ok", False):
        geometric_ok = False
        contract["geometric_ok"] = False
        contract["fails"] = list(contract.get("fails") or []) + list(dim_report.get("fails") or [])
        from integrations.blender.architect_qa import classify_qa_status

        contract["status"] = classify_qa_status(
            geometric_ok=False,
            camera_cheats=cheats,
            human_png_checked=bool(args.human_png_checked),
        )
        contract["architect_pass"] = False
        contract["all_ok"] = False

    out_summary = args.out / "qa_summary.json"
    out_summary.parent.mkdir(parents=True, exist_ok=True)
    out_summary.write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    exp_summary = ROOT / "experiments/villa-2story-3bed-2026-07-13/qa_summary.json"
    exp_summary.write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    print(
        f"status={contract['status']} geometric_ok={contract['geometric_ok']} "
        f"architect_pass={contract['architect_pass']} dim_ok={dim_report.get('ok')} "
        f"summary={out_summary}"
    )
    # Exit 0 = geometric + dimension gate; architect_pass is a stricter claim field.
    return 0 if geometric_ok and not cheats and dim_report.get("ok", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
