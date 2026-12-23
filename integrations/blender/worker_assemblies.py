"""Blender assembly builders for doorsets, fenestration, and stair flights.

Runs inside Blender (imported by ``worker_script``). Geometry is engineering-inspired:
door/window parts follow industrial doorset/fenestration vocabulary; stair rise/going
defaults sit inside common IBC §1011.5 / dwelling exceptions ranges (meters).
"""

from __future__ import annotations

import math
from typing import Any


def _ensure_material(bpy: object, name: str, color: tuple[float, float, float]) -> object:
    mat = bpy.data.materials.get(name)  # type: ignore[attr-defined]
    if mat is None:
        mat = bpy.data.materials.new(name=name)  # type: ignore[attr-defined]
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = (*color, 1.0)
            if "Glass" in name or "Glazing" in name:
                # Blender 4+/5 Principled: Transmission Weight; fall back silently.
                if "Transmission Weight" in bsdf.inputs:
                    bsdf.inputs["Transmission Weight"].default_value = 0.85
                elif "Transmission" in bsdf.inputs:
                    bsdf.inputs["Transmission"].default_value = 0.85
                bsdf.inputs["Roughness"].default_value = 0.05
            if "Metal" in name or "Handle" in name:
                bsdf.inputs["Metallic"].default_value = 0.85
                bsdf.inputs["Roughness"].default_value = 0.25
    return mat


def _place_box(
    bpy: object,
    *,
    name: str,
    location: tuple[float, float, float],
    size: tuple[float, float, float],
    material: str | None = None,
    color: tuple[float, float, float] = (0.7, 0.7, 0.7),
) -> object:
    """Create a solid box with full extents ``size`` centered at ``location``.

    Scale is applied at the origin first, then location is set — so the object
    origin stays at the geometric center (required for readable stair orientation).
    """
    # Avoid multi-select transform_apply side effects in background Blender.
    bpy.ops.object.select_all(action="DESELECT")  # type: ignore[attr-defined]
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=(0.0, 0.0, 0.0))  # type: ignore[attr-defined]
    obj = bpy.context.active_object  # type: ignore[attr-defined]
    obj.name = name
    obj.scale = (size[0] / 2.0, size[1] / 2.0, size[2] / 2.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)  # type: ignore[attr-defined]
    obj.location = location
    if material:
        mat = _ensure_material(bpy, material, color)
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
    return obj


def _vec3(raw: object, default: list[float]) -> tuple[float, float, float]:
    if isinstance(raw, list) and len(raw) == 3:
        return (float(raw[0]), float(raw[1]), float(raw[2]))
    return (float(default[0]), float(default[1]), float(default[2]))


def create_door_assembly(bpy: object, params: dict[str, Any]) -> list[str]:
    """Build a hinged doorset: frame, threshold, stile/rail leaf, optional glass, handle.

    ``facing``: wall normal the door faces into the room from — ``+Y``, ``-Y``, ``+X``, ``-X``.
    Clear opening defaults ~0.90 × 2.10 m (common residential leaf class; not a universal ISO size).
    """
    prefix = str(params.get("name", "Door"))
    loc = _vec3(params.get("location", [0.0, 0.0, 1.05]), [0.0, 0.0, 1.05])
    width = float(params.get("width", 0.90))
    height = float(params.get("height", 2.10))
    leaf_t = float(params.get("leaf_thickness", 0.040))
    frame_w = float(params.get("frame_width", 0.050))
    frame_d = float(params.get("frame_depth", 0.100))
    glazed = bool(params.get("glazed", True))
    facing = str(params.get("facing", "+Y")).upper()

    # Local axes: U along leaf width, V along thickness (into room), W up.
    if facing in {"+Y", "-Y"}:
        u_axis, v_axis = 0, 1
        v_sign = 1.0 if facing == "+Y" else -1.0
    else:
        u_axis, v_axis = 1, 0
        v_sign = 1.0 if facing == "+X" else -1.0

    def offset(du: float, dv: float, dw: float) -> tuple[float, float, float]:
        xyz = [loc[0], loc[1], loc[2]]
        axes = [0.0, 0.0, 0.0]
        axes[u_axis] = du
        axes[v_axis] = dv * v_sign
        axes[2] = dw
        return (xyz[0] + axes[0], xyz[1] + axes[1], xyz[2] + axes[2])

    def size_uvw(su: float, sv: float, sw: float) -> tuple[float, float, float]:
        s = [0.0, 0.0, 0.0]
        s[u_axis] = su
        s[v_axis] = sv
        s[2] = sw
        return (s[0], s[1], s[2])

    names: list[str] = []
    z0 = loc[2] - height / 2.0
    handle_aff = float(params.get("handle_height_aff_m", 1.05))
    dw_handle = (z0 + handle_aff) - loc[2]
    stile = 0.090
    lock_du = width / 2.0 - stile * 0.62
    v_inset = frame_d * 0.12

    # Frame jambs + head — recessed into wall thickness (not pasted on face).
    jambs = (
        ("FrameLeft", -(width / 2.0 + frame_w / 2.0)),
        ("FrameRight", width / 2.0 + frame_w / 2.0),
    )
    for side, du in jambs:
        n = f"{prefix}_{side}"
        _place_box(
            bpy,
            name=n,
            location=offset(du, v_inset, 0.0),
            size=size_uvw(frame_w, frame_d, height + frame_w),
            material="MatDoorFrame",
            color=(0.35, 0.22, 0.12),
        )
        names.append(n)
    n = f"{prefix}_FrameHead"
    _place_box(
        bpy,
        name=n,
        location=offset(0.0, v_inset, height / 2.0 + frame_w / 2.0),
        size=size_uvw(width + 2.0 * frame_w, frame_d, frame_w),
        material="MatDoorFrame",
        color=(0.35, 0.22, 0.12),
    )
    names.append(n)

    n = f"{prefix}_Threshold"
    _place_box(
        bpy,
        name=n,
        location=offset(0.0, v_inset + 0.02, z0 - loc[2] + 0.01),
        size=size_uvw(width + 0.02, 0.08, 0.02),
        material="MatDoorThreshold",
        color=(0.25, 0.25, 0.28),
    )
    names.append(n)

    # Stile / rail leaf (not a single slab).
    rail_bot, rail_mid, rail_top = 0.160, 0.100, 0.110
    parts: list[tuple[str, float, float, tuple[float, float, float]]] = [
        (
            "StileHinge",
            -(width / 2.0 - stile / 2.0),
            0.0,
            size_uvw(stile, leaf_t, height - 0.01),
        ),
        (
            "StileLock",
            width / 2.0 - stile / 2.0,
            0.0,
            size_uvw(stile, leaf_t, height - 0.01),
        ),
        (
            "RailBottom",
            0.0,
            z0 + rail_bot / 2.0 + 0.005 - loc[2],
            size_uvw(width - 2.0 * stile, leaf_t, rail_bot),
        ),
        (
            "RailMid",
            0.0,
            0.05,
            size_uvw(width - 2.0 * stile, leaf_t, rail_mid),
        ),
        (
            "RailTop",
            0.0,
            height / 2.0 - rail_top / 2.0 - 0.005,
            size_uvw(width - 2.0 * stile, leaf_t, rail_top),
        ),
    ]
    for part, du, dw, sz in parts:
        n = f"{prefix}_{part}"
        _place_box(
            bpy,
            name=n,
            location=offset(du, v_inset, dw),
            size=sz,
            material="MatDoorLeaf",
            color=(0.42, 0.26, 0.14),
        )
        names.append(n)

    panel_w = width - 2.0 * stile - 0.01
    if glazed:
        # Lower solid panel + upper glazed light (common residential pattern).
        n = f"{prefix}_PanelLower"
        lower_h = max(0.35, height * 0.28)
        _place_box(
            bpy,
            name=n,
            location=offset(0.0, v_inset, -height * 0.18),
            size=size_uvw(panel_w, leaf_t * 0.6, lower_h),
            material="MatDoorPanel",
            color=(0.48, 0.30, 0.16),
        )
        names.append(n)
        n = f"{prefix}_Glass"
        _place_box(
            bpy,
            name=n,
            location=offset(0.0, v_inset, height * 0.22),
            size=size_uvw(panel_w * 0.92, 0.008, height * 0.32),
            material="MatDoorGlazing",
            color=(0.65, 0.80, 0.92),
        )
        names.append(n)
    else:
        n = f"{prefix}_Panel"
        _place_box(
            bpy,
            name=n,
            location=offset(0.0, v_inset, 0.0),
            size=size_uvw(panel_w, leaf_t * 0.55, height - rail_bot - rail_top - 0.05),
            material="MatDoorPanel",
            color=(0.48, 0.30, 0.16),
        )
        names.append(n)

    # Lever handle on lock stile at ~1.05 m AFF (not door geometric center / floor).
    n = f"{prefix}_HandleRose"
    _place_box(
        bpy,
        name=n,
        location=offset(lock_du, v_inset + leaf_t / 2.0 + 0.01, dw_handle),
        size=size_uvw(0.05, 0.02, 0.05),
        material="MatDoorHandleMetal",
        color=(0.75, 0.75, 0.78),
    )
    names.append(n)
    n = f"{prefix}_HandleLever"
    _place_box(
        bpy,
        name=n,
        location=offset(lock_du + 0.06, v_inset + leaf_t / 2.0 + 0.025, dw_handle),
        size=size_uvw(0.12, 0.02, 0.025),
        material="MatDoorHandleMetal",
        color=(0.75, 0.75, 0.78),
    )
    names.append(n)
    return names


def create_window_assembly(bpy: object, params: dict[str, Any]) -> list[str]:
    """Punched window: outer frame, sill, sash, double glazing (IGU look), optional mullion."""
    prefix = str(params.get("name", "Window"))
    loc = list(_vec3(params.get("location", [0.0, 0.0, 1.5]), [0.0, 0.0, 1.5]))
    width = float(params.get("width", 1.20))
    height = float(params.get("height", 1.40))
    if "sill_m" in params:
        sill = float(params["sill_m"])
        loc[2] = sill + height / 2.0
    loc = (float(loc[0]), float(loc[1]), float(loc[2]))
    frame_w = float(params.get("frame_width", 0.060))
    frame_d = float(params.get("frame_depth", 0.090))
    facing = str(params.get("facing", "+Y")).upper()
    mullion = bool(params.get("mullion", width >= 1.35))
    operable = bool(params.get("operable", True))
    v_inset = frame_d * 0.10

    if facing in {"+Y", "-Y"}:
        u_axis, v_axis = 0, 1
        v_sign = 1.0 if facing == "+Y" else -1.0
    else:
        u_axis, v_axis = 1, 0
        v_sign = 1.0 if facing == "+X" else -1.0

    def offset(du: float, dv: float, dw: float) -> tuple[float, float, float]:
        axes = [0.0, 0.0, 0.0]
        axes[u_axis] = du
        axes[v_axis] = dv * v_sign
        axes[2] = dw
        return (loc[0] + axes[0], loc[1] + axes[1], loc[2] + axes[2])

    def size_uvw(su: float, sv: float, sw: float) -> tuple[float, float, float]:
        s = [0.0, 0.0, 0.0]
        s[u_axis] = su
        s[v_axis] = sv
        s[2] = sw
        return (s[0], s[1], s[2])

    names: list[str] = []
    # Outer frame (4 members).
    for side, du, dw, su, sw in (
        ("FrameLeft", -(width / 2.0 + frame_w / 2.0), 0.0, frame_w, height + 2 * frame_w),
        ("FrameRight", width / 2.0 + frame_w / 2.0, 0.0, frame_w, height + 2 * frame_w),
        ("FrameHead", 0.0, height / 2.0 + frame_w / 2.0, width + 2 * frame_w, frame_w),
        ("FrameSill", 0.0, -(height / 2.0 + frame_w / 2.0), width + 2 * frame_w, frame_w),
    ):
        n = f"{prefix}_{side}"
        _place_box(
            bpy,
            name=n,
            location=offset(du, v_inset, dw),
            size=size_uvw(su, frame_d, sw),
            material="MatWindowFrame",
            color=(0.82, 0.82, 0.80),
        )
        names.append(n)

    # Projecting exterior sill (weathering) — nose outside wall face.
    n = f"{prefix}_SillNose"
    _place_box(
        bpy,
        name=n,
        location=offset(0.0, -frame_d / 2.0 - 0.05, -(height / 2.0 + frame_w / 2.0)),
        size=size_uvw(width + 2 * frame_w + 0.06, 0.10, 0.035),
        material="MatWindowSill",
        color=(0.55, 0.55, 0.52),
    )
    names.append(n)

    sash_inset = 0.015
    sash_w = width - 2 * sash_inset
    sash_h = height - 2 * sash_inset
    sash_t = 0.040
    # Inner sash frame.
    for side, du, dw, su, sw in (
        ("SashLeft", -(sash_w / 2.0 - 0.025), 0.0, 0.05, sash_h),
        ("SashRight", sash_w / 2.0 - 0.025, 0.0, 0.05, sash_h),
        ("SashTop", 0.0, sash_h / 2.0 - 0.025, sash_w, 0.05),
        ("SashBottom", 0.0, -(sash_h / 2.0 - 0.025), sash_w, 0.05),
    ):
        n = f"{prefix}_{side}"
        _place_box(
            bpy,
            name=n,
            location=offset(du, v_inset + 0.02 if operable else v_inset, dw),
            size=size_uvw(su, sash_t, sw),
            material="MatWindowSash",
            color=(0.88, 0.88, 0.86),
        )
        names.append(n)

    if mullion:
        n = f"{prefix}_Mullion"
        _place_box(
            bpy,
            name=n,
            location=offset(0.0, 0.01, 0.0),
            size=size_uvw(0.05, sash_t, sash_h - 0.1),
            material="MatWindowSash",
            color=(0.88, 0.88, 0.86),
        )
        names.append(n)

    # IGU: outer + inner lite with cavity (simplified 6/16/6 look).
    glass_w = sash_w - 0.12
    glass_h = sash_h - 0.12
    for lite, dv, mat in (
        ("GlassOuter", -0.010, "MatWindowGlazing"),
        ("GlassInner", 0.010, "MatWindowGlazing"),
    ):
        n = f"{prefix}_{lite}"
        _place_box(
            bpy,
            name=n,
            location=offset(0.0, dv, 0.0),
            size=size_uvw(glass_w, 0.006, glass_h),
            material=mat,
            color=(0.55, 0.75, 0.90),
        )
        names.append(n)

    n = f"{prefix}_Spacer"
    _place_box(
        bpy,
        name=n,
        location=offset(0.0, 0.0, 0.0),
        size=size_uvw(glass_w * 0.98, 0.016, 0.012),
        material="MatWindowSpacer",
        color=(0.4, 0.4, 0.42),
    )
    # Spacer only at perimeter would be better; thin bar as marker of IGU cavity.
    names.append(n)
    return names


def create_wardrobe_builtin(bpy: object, params: dict[str, Any]) -> list[str]:
    """Built-in wardrobe (کمد) — carcass against wall + double sliding-style doors.

    ``wall``: ``W|E|N|S`` — which exterior wall the back touches.
    ``along_center``: center coordinate along the wall run (Y for W/E, X for N/S).
    ``width`` / ``depth`` / ``height``: carcass clear (m).
    ``floor_z``: top of structural slab (AFF 0 for room finishes).
    """
    prefix = str(params.get("name", "Wardrobe"))
    wall = str(params.get("wall", "W")).upper()
    along = float(params.get("along_center", 0.0))
    width = float(params.get("width", 2.0))
    depth = float(params.get("depth", 0.58))
    height = float(params.get("height", 2.40))
    floor_z = float(params.get("floor_z", 0.15))
    panel_t = float(params.get("panel_thickness", 0.018))
    back_x = float(params.get("back_plane", 0.0))

    names: list[str] = []
    z_mid = floor_z + height / 2.0
    carcass_h = height - 0.02

    if wall == "W":
        cx = back_x + depth / 2.0 - panel_t / 2.0
        back_loc = (back_x - panel_t / 2.0, along, z_mid)
        back_size = (panel_t, width, carcass_h)
        left_loc = (cx, along - width / 2.0 + panel_t / 2.0, z_mid)
        right_loc = (cx, along + width / 2.0 - panel_t / 2.0, z_mid)
        side_size = (depth - panel_t, panel_t, carcass_h)
        top_loc = (cx, along, floor_z + height - panel_t / 2.0)
        top_size = (depth, width, panel_t)
        door_x = back_x + depth - panel_t - 0.02
    elif wall == "E":
        cx = back_x - depth / 2.0 + panel_t / 2.0
        back_loc = (back_x + panel_t / 2.0, along, z_mid)
        back_size = (panel_t, width, carcass_h)
        left_loc = (cx, along - width / 2.0 + panel_t / 2.0, z_mid)
        right_loc = (cx, along + width / 2.0 - panel_t / 2.0, z_mid)
        side_size = (depth - panel_t, panel_t, carcass_h)
        top_loc = (cx, along, floor_z + height - panel_t / 2.0)
        top_size = (depth, width, panel_t)
        door_x = back_x - (depth - panel_t - 0.02)
    else:
        raise ValueError(f"wardrobe wall {wall!r} — W|E only for now")

    for part, loc, size, mat, col in (
        ("CarcassBack", back_loc, back_size, "MatWardrobeCarcass", (0.42, 0.30, 0.18)),
        ("CarcassLeft", left_loc, side_size, "MatWardrobeCarcass", (0.44, 0.32, 0.20)),
        ("CarcassRight", right_loc, side_size, "MatWardrobeCarcass", (0.44, 0.32, 0.20)),
        ("CarcassTop", top_loc, top_size, "MatWardrobeCarcass", (0.40, 0.28, 0.16)),
    ):
        n = f"{prefix}_{part}"
        _place_box(bpy, name=n, location=loc, size=size, material=mat, color=col)
        names.append(n)

    # Bottom shelf / plinth on slab (same plane as room floor).
    n = f"{prefix}_Plinth"
    _place_box(
        bpy,
        name=n,
        location=(cx, along, floor_z + panel_t / 2.0),
        size=(depth - panel_t, width - 2 * panel_t, panel_t),
        material="MatWardrobeCarcass",
        color=(0.38, 0.26, 0.14),
    )
    names.append(n)

    # Rail cue.
    n = f"{prefix}_HangingRail"
    _place_box(
        bpy,
        name=n,
        location=(cx, along, floor_z + 1.95),
        size=(depth * 0.55, width - 0.20, 0.025),
        material="MatWardrobeRail",
        color=(0.72, 0.72, 0.75),
    )
    names.append(n)

    # Double doors (each half width).
    leaf_w = (width - 0.04) / 2.0
    for i, sign in enumerate((-1, 1)):
        n = f"{prefix}_Door_{i + 1:02d}"
        _place_box(
            bpy,
            name=n,
            location=(door_x, along + sign * (leaf_w / 2.0 + 0.01), floor_z + height / 2.0),
            size=(0.022, leaf_w, height - 0.08),
            material="MatWardrobeDoor",
            color=(0.55, 0.38, 0.22),
        )
        names.append(n)

    return names


def create_stair_flight(bpy: object, params: dict[str, Any]) -> list[str]:
    """Straight stair ascending in +Z along ``direction`` (plan run).

    Geometry contract (verified by open-proof):
    - Tread_i.z < Tread_{i+1}.z (ascends to upper floor)
    - Object origins at each part's geometric center
    - Nosing overhangs toward the approach (against ``direction``)
    - Stringers/handrails default off (floor-bar stringers failed visual QA)

    Defaults: going ≥ 0.28 m, 2R+G ≈ 0.63–0.64 (مبحث ۴ educational band).

    Mid-flight پاگرد: if riser_count > max_risers_per_flight (default 12),
    an intermediate landing is inserted (مبحث ۴ secondary accessibility cue).
    """
    prefix = str(params.get("name", "Stair"))
    origin = _vec3(params.get("location", [0.0, 0.0, 0.0]), [0.0, 0.0, 0.0])
    rise = float(params.get("rise", 0.1775))
    going = float(params.get("going", 0.280))
    riser_count = int(params.get("riser_count", 17))
    width = float(params.get("width", 1.10))
    direction = str(params.get("direction", "+Y")).upper()
    nosing = float(params.get("nosing", 0.025))
    with_handrail = bool(params.get("with_handrail", False))
    with_stringers = bool(params.get("with_stringers", False))
    with_landing = bool(params.get("with_landing", True))
    landing_depth = float(params.get("landing_depth", 1.10))
    max_risers = int(params.get("max_risers_per_flight", 12))
    mid_landing_depth = float(params.get("mid_landing_depth", max(width, 1.10)))
    mid_mode = str(params.get("with_mid_landing", "auto")).lower()

    if riser_count < 2:
        raise ValueError("riser_count must be >= 2")
    if not (0.10 <= rise <= 0.20):
        raise ValueError("rise out of educational safety band 0.10–0.20 m")
    if going < 0.28:
        raise ValueError("going must be >= 0.28 m (مبحث ۴ min کف‌پله / educational rule)")
    if mid_landing_depth + 1e-9 < width:
        raise ValueError("mid_landing_depth must be >= stair width (پاگرد depth cue)")

    if direction == "+Y":
        dx, dy = 0.0, 1.0
    elif direction == "-Y":
        dx, dy = 0.0, -1.0
    elif direction == "+X":
        dx, dy = 1.0, 0.0
    elif direction == "-X":
        dx, dy = -1.0, 0.0
    else:
        raise ValueError(f"unsupported direction: {direction}")

    # Split long flights: auto mid پاگرد when > max_risers (default 12).
    need_mid = mid_mode == "true" or (mid_mode == "auto" and riser_count > max_risers)
    if mid_mode == "false":
        need_mid = False
    if need_mid and riser_count < 4:
        raise ValueError("mid landing needs riser_count >= 4")

    first_count = riser_count
    second_count = 0
    if need_mid:
        first_count = (riser_count + 1) // 2
        second_count = riser_count - first_count
        if first_count > max_risers or second_count > max_risers:
            # Force both segments ≤ max_risers
            first_count = min(max_risers, riser_count - 1)
            second_count = riser_count - first_count
            if second_count > max_risers:
                raise ValueError(
                    f"riser_count={riser_count} needs >1 mid landing; "
                    f"split manually (max {max_risers}/flight)"
                )

    wx, wy = -dy, dx
    names: list[str] = []
    tread_t = 0.040
    riser_t = 0.025
    rail_clear = 0.90
    side_off = width / 2.0 - 0.06

    def place_flight_segment(
        *,
        start_index: int,
        count: int,
        run_origin: tuple[float, float, float],
        name_offset: int,
    ) -> None:
        """Place ``count`` risers/treads starting at global riser index ``name_offset``."""
        for i in range(count):
            gi = name_offset + i
            rx = run_origin[0] + dx * (i * going + riser_t / 2.0)
            ry = run_origin[1] + dy * (i * going + riser_t / 2.0)
            rz = run_origin[2] + i * rise + rise / 2.0
            n = f"{prefix}_Riser_{gi + 1:02d}"
            size = (riser_t, width, rise) if abs(dx) > 0.5 else (width, riser_t, rise)
            _place_box(
                bpy,
                name=n,
                location=(rx, ry, rz),
                size=size,
                material="MatStairRiser",
                color=(0.70, 0.68, 0.62),
            )
            names.append(n)

            tx = run_origin[0] + dx * (i * going + going / 2.0 - nosing / 2.0)
            ty = run_origin[1] + dy * (i * going + going / 2.0 - nosing / 2.0)
            tz = run_origin[2] + (i + 1) * rise - tread_t / 2.0
            n = f"{prefix}_Tread_{gi + 1:02d}"
            if abs(dx) > 0.5:
                size = (going + nosing, width, tread_t)
            else:
                size = (width, going + nosing, tread_t)
            _place_box(
                bpy,
                name=n,
                location=(tx, ty, tz),
                size=size,
                material="MatStairTread",
                color=(0.45, 0.32, 0.20),
            )
            names.append(n)

    def place_platform(
        name: str,
        *,
        along0: float,
        z_top: float,
        depth: float,
        material: str = "MatStairLanding",
        color: tuple[float, float, float] = (0.45, 0.32, 0.20),
    ) -> None:
        lx = origin[0] + dx * (along0 + depth / 2.0)
        ly = origin[1] + dy * (along0 + depth / 2.0)
        lz = z_top - tread_t / 2.0
        size = (depth, width, tread_t) if abs(dx) > 0.5 else (width, depth, tread_t)
        _place_box(
            bpy,
            name=name,
            location=(lx, ly, lz),
            size=size,
            material=material,
            color=color,
        )
        names.append(name)

    def place_pitched_rail(
        name: str,
        *,
        run_origin: tuple[float, float, float],
        count: int,
    ) -> None:
        seg_run = count * going
        seg_rise = count * rise
        slope_len = math.sqrt(seg_run * seg_run + seg_rise * seg_rise)
        pitch = math.atan(rise / going)
        hx = run_origin[0] + dx * (seg_run / 2.0) + wx * side_off
        hy = run_origin[1] + dy * (seg_run / 2.0) + wy * side_off
        hz = run_origin[2] + seg_rise / 2.0 + rail_clear
        size = (slope_len, 0.04, 0.04) if abs(dx) > 0.5 else (0.04, slope_len, 0.04)
        rail = _place_box(
            bpy,
            name=name,
            location=(hx, hy, hz),
            size=size,
            material="MatStairHandrail",
            color=(0.20, 0.20, 0.22),
        )
        bpy.ops.object.select_all(action="DESELECT")  # type: ignore[attr-defined]
        rail.select_set(True)
        bpy.context.view_layer.objects.active = rail  # type: ignore[attr-defined]
        if abs(dy) > 0.5:
            rail.rotation_euler[0] = pitch if dy > 0 else -pitch
        else:
            rail.rotation_euler[1] = -pitch if dx > 0 else pitch
        bpy.ops.object.transform_apply(  # type: ignore[attr-defined]
            location=False, rotation=True, scale=False
        )
        names.append(name)

    def place_edge_rail(
        name_prefix: str,
        *,
        along0: float,
        z_top: float,
        depth: float,
    ) -> None:
        lx0 = origin[0] + dx * (along0 + depth / 2.0) + wx * side_off
        ly0 = origin[1] + dy * (along0 + depth / 2.0) + wy * side_off
        lz0 = z_top + rail_clear
        ln = f"{name_prefix}Rail"
        lsize = (depth, 0.04, 0.04) if abs(dx) > 0.5 else (0.04, depth, 0.04)
        _place_box(
            bpy,
            name=ln,
            location=(lx0, ly0, lz0),
            size=lsize,
            material="MatStairHandrail",
            color=(0.20, 0.20, 0.22),
        )
        names.append(ln)
        for pi, along in enumerate((0.12, depth - 0.12)):
            px = origin[0] + dx * (along0 + along) + wx * side_off
            py = origin[1] + dy * (along0 + along) + wy * side_off
            pz = z_top + rail_clear / 2.0
            pn = f"{name_prefix}Post_{pi + 1:02d}"
            _place_box(
                bpy,
                name=pn,
                location=(px, py, pz),
                size=(0.04, 0.04, rail_clear),
                material="MatStairHandrail",
                color=(0.25, 0.25, 0.28),
            )
            names.append(pn)

    # --- First flight ---
    place_flight_segment(
        start_index=0,
        count=first_count,
        run_origin=origin,
        name_offset=0,
    )
    along = first_count * going
    z_after_first = origin[2] + first_count * rise

    if need_mid:
        place_platform(
            f"{prefix}_MidLanding",
            along0=along,
            z_top=z_after_first,
            depth=mid_landing_depth,
            material="MatMidPagard",
            color=(0.72, 0.48, 0.22),
        )
        along += mid_landing_depth
        run2_origin = (
            origin[0] + dx * along,
            origin[1] + dy * along,
            z_after_first,
        )
        place_flight_segment(
            start_index=0,
            count=second_count,
            run_origin=run2_origin,
            name_offset=first_count,
        )
        along += second_count * going
        z_top = z_after_first + second_count * rise
    else:
        run2_origin = origin
        second_count = 0
        z_top = z_after_first

    if with_stringers:
        # Approximate full envelope skirt (educational); mid landing still readable.
        total_along = along if need_mid else riser_count * going
        skirt_h = 0.18
        for _side, sign in (("StringerL", -1.0), ("StringerR", 1.0)):
            n = f"{prefix}_{_side}"
            sx = origin[0] + dx * (total_along / 2.0) + wx * sign * (width / 2.0 + 0.03)
            sy = origin[1] + dy * (total_along / 2.0) + wy * sign * (width / 2.0 + 0.03)
            sz = origin[2] + skirt_h / 2.0
            size = (total_along, 0.04, skirt_h) if abs(dx) > 0.5 else (0.04, total_along, skirt_h)
            _place_box(
                bpy,
                name=n,
                location=(sx, sy, sz),
                size=size,
                material="MatStairStringer",
                color=(0.38, 0.28, 0.18),
            )
            names.append(n)

    if with_landing:
        place_platform(
            f"{prefix}_Landing",
            along0=along,
            z_top=z_top,
            depth=landing_depth,
        )

    if with_handrail:
        place_pitched_rail(f"{prefix}_Handrail", run_origin=origin, count=first_count)
        post_step = max(2, first_count // 4)
        for i in range(0, first_count, post_step):
            tread_z = origin[2] + (i + 1) * rise
            bx = origin[0] + dx * (i * going + going / 2.0) + wx * side_off
            by = origin[1] + dy * (i * going + going / 2.0) + wy * side_off
            bz = tread_z + 0.04 + rail_clear / 2.0
            bn = f"{prefix}_Baluster_{i + 1:02d}"
            _place_box(
                bpy,
                name=bn,
                location=(bx, by, bz),
                size=(0.03, 0.03, rail_clear),
                material="MatStairHandrail",
                color=(0.25, 0.25, 0.28),
            )
            names.append(bn)

        if need_mid:
            mid_along0 = first_count * going
            place_edge_rail(
                f"{prefix}_MidLanding",
                along0=mid_along0,
                z_top=z_after_first,
                depth=mid_landing_depth,
            )
            place_pitched_rail(
                f"{prefix}_Handrail_Upper",
                run_origin=run2_origin,
                count=second_count,
            )
            post_step2 = max(2, second_count // 4)
            for i in range(0, second_count, post_step2):
                tread_z = z_after_first + (i + 1) * rise
                bx = run2_origin[0] + dx * (i * going + going / 2.0) + wx * side_off
                by = run2_origin[1] + dy * (i * going + going / 2.0) + wy * side_off
                bz = tread_z + 0.04 + rail_clear / 2.0
                bn = f"{prefix}_BalusterU_{i + 1:02d}"
                _place_box(
                    bpy,
                    name=bn,
                    location=(bx, by, bz),
                    size=(0.03, 0.03, rail_clear),
                    material="MatStairHandrail",
                    color=(0.25, 0.25, 0.28),
                )
                names.append(bn)

        if with_landing:
            place_edge_rail(
                f"{prefix}_Landing",
                along0=along,
                z_top=z_top,
                depth=landing_depth,
            )

    bpy.ops.object.select_all(action="DESELECT")  # type: ignore[attr-defined]
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=origin)  # type: ignore[attr-defined]
    marker = bpy.context.active_object  # type: ignore[attr-defined]
    marker.name = f"{prefix}_Root"
    marker["mid_landing"] = need_mid
    marker["first_flight_risers"] = first_count
    marker["second_flight_risers"] = second_count
    marker["max_risers_per_flight"] = max_risers
    names.append(marker.name)
    return names


def expected_door_names(prefix: str, *, glazed: bool = True) -> list[str]:
    base = [
        f"{prefix}_FrameLeft",
        f"{prefix}_FrameRight",
        f"{prefix}_FrameHead",
        f"{prefix}_Threshold",
        f"{prefix}_StileHinge",
        f"{prefix}_StileLock",
        f"{prefix}_RailBottom",
        f"{prefix}_RailMid",
        f"{prefix}_RailTop",
        f"{prefix}_HandleRose",
        f"{prefix}_HandleLever",
    ]
    if glazed:
        base.extend([f"{prefix}_PanelLower", f"{prefix}_Glass"])
    else:
        base.append(f"{prefix}_Panel")
    return base


def expected_window_names(prefix: str, *, mullion: bool = False) -> list[str]:
    names = [
        f"{prefix}_FrameLeft",
        f"{prefix}_FrameRight",
        f"{prefix}_FrameHead",
        f"{prefix}_FrameSill",
        f"{prefix}_SillNose",
        f"{prefix}_SashLeft",
        f"{prefix}_SashRight",
        f"{prefix}_SashTop",
        f"{prefix}_SashBottom",
        f"{prefix}_GlassOuter",
        f"{prefix}_GlassInner",
        f"{prefix}_Spacer",
    ]
    if mullion:
        names.append(f"{prefix}_Mullion")
    return names


def expected_stair_names(
    prefix: str,
    *,
    riser_count: int,
    with_handrail: bool = False,
    with_stringers: bool = False,
    with_landing: bool = True,
    max_risers_per_flight: int = 12,
    with_mid_landing: str = "auto",
) -> list[str]:
    names: list[str] = []
    for i in range(1, riser_count + 1):
        names.append(f"{prefix}_Riser_{i:02d}")
        names.append(f"{prefix}_Tread_{i:02d}")
    need_mid = with_mid_landing == "true" or (
        with_mid_landing == "auto" and riser_count > max_risers_per_flight
    )
    first = (riser_count + 1) // 2 if need_mid else riser_count
    second = riser_count - first if need_mid else 0
    if with_stringers:
        names.extend([f"{prefix}_StringerL", f"{prefix}_StringerR"])
    if need_mid:
        names.append(f"{prefix}_MidLanding")
    if with_landing:
        names.append(f"{prefix}_Landing")
    if with_handrail:
        names.append(f"{prefix}_Handrail")
        post_step = max(2, first // 4)
        for i in range(0, first, post_step):
            names.append(f"{prefix}_Baluster_{i + 1:02d}")
        if need_mid:
            names.extend(
                [
                    f"{prefix}_MidLandingRail",
                    f"{prefix}_MidLandingPost_01",
                    f"{prefix}_MidLandingPost_02",
                    f"{prefix}_Handrail_Upper",
                ]
            )
            post_step2 = max(2, second // 4) if second else 2
            for i in range(0, second, post_step2):
                names.append(f"{prefix}_BalusterU_{i + 1:02d}")
        if with_landing:
            names.extend(
                [
                    f"{prefix}_LandingRail",
                    f"{prefix}_LandingPost_01",
                    f"{prefix}_LandingPost_02",
                ]
            )
    names.append(f"{prefix}_Root")
    return names
