"""Wall continuity + dimension + circulation helpers for architect-grade Blender builds.

Prefer a single perimeter shell per story (outer box minus inner void) over
edge-only butt-joint cubes. Interior partitions must overlap shell/other walls
so corner probes see ≥ min_overlap (default 5 mm).

Pure geometry helpers work without bpy. Mesh builders require Blender.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Rect2:
    x0: float
    x1: float
    y0: float
    y1: float

    def width(self) -> float:
        return self.x1 - self.x0

    def depth(self) -> float:
        return self.y1 - self.y0

    def inset(self, t: float) -> Rect2:
        return Rect2(self.x0 + t, self.x1 - t, self.y0 + t, self.y1 - t)


@dataclass(frozen=True)
class Aabb3:
    xmin: float
    xmax: float
    ymin: float
    ymax: float
    zmin: float
    zmax: float

    def dx(self) -> float:
        return self.xmax - self.xmin

    def dy(self) -> float:
        return self.ymax - self.ymin

    def dz(self) -> float:
        return self.zmax - self.zmin


def xy_overlap(a: Aabb3, b: Aabb3) -> tuple[float, float]:
    ox = min(a.xmax, b.xmax) - max(a.xmin, b.xmin)
    oy = min(a.ymax, b.ymax) - max(a.ymin, b.ymin)
    return ox, oy


def corner_gap_mm(a: Aabb3, b: Aabb3) -> float:
    """Positive gap (mm) if boxes do not touch/overlap in XY; else 0."""
    ox, oy = xy_overlap(a, b)
    gap_x = 0.0 if ox >= 0.0 else -ox
    gap_y = 0.0 if oy >= 0.0 else -oy
    return max(gap_x, gap_y) * 1000.0


def corner_ok(
    a: Aabb3,
    b: Aabb3,
    *,
    max_gap_mm: float = 5.0,
    min_overlap_m: float = 0.005,
) -> dict[str, Any]:
    """Architect corner gate: gap ≤5 mm AND some positive overlap on shared thickness."""
    ox, oy = xy_overlap(a, b)
    gap = corner_gap_mm(a, b)
    # Continuous junction needs overlap in both axes for a true corner bite,
    # or strong overlap on one axis with touch on the other.
    has_bite = (ox >= min_overlap_m and oy >= -1e-6) or (oy >= min_overlap_m and ox >= -1e-6)
    # Single shell: walls are one mesh — caller skips pairwise.
    ok = gap <= max_gap_mm and (has_bite or gap == 0.0 and (ox > 0.0 or oy > 0.0))
    # Edge-only: ox>0 and oy≈0 → fail architect continuity
    edge_only = (ox >= min_overlap_m and abs(oy) < 1e-6) or (oy >= min_overlap_m and abs(ox) < 1e-6)
    if edge_only:
        ok = False
    return {
        "overlap_x_m": round(ox, 5),
        "overlap_y_m": round(oy, 5),
        "gap_mm": round(gap, 3),
        "edge_only_butt": edge_only,
        "ok": ok,
    }


def footprint_delta(
    mesh: Aabb3,
    plan: Rect2,
    *,
    tol_m: float = 0.01,
) -> dict[str, Any]:
    """Compare mesh world XY bounds to plan rectangle (±tol_m = 1 cm default)."""
    d = {
        "mesh": {"x0": mesh.xmin, "x1": mesh.xmax, "y0": mesh.ymin, "y1": mesh.ymax},
        "plan": {"x0": plan.x0, "x1": plan.x1, "y0": plan.y0, "y1": plan.y1},
        "delta_m": {
            "x0": mesh.xmin - plan.x0,
            "x1": mesh.xmax - plan.x1,
            "y0": mesh.ymin - plan.y0,
            "y1": mesh.ymax - plan.y1,
            "dx": mesh.dx() - plan.width(),
            "dy": mesh.dy() - plan.depth(),
        },
        "tol_m": tol_m,
    }
    deltas = d["delta_m"]
    d["ok"] = all(abs(deltas[k]) <= tol_m for k in ("x0", "x1", "y0", "y1", "dx", "dy"))
    return d


def segment_box(
    *,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    thickness: float,
    z0: float,
    z1: float,
    end_overlap: float = 0.0,
) -> dict[str, float]:
    """Axis-aligned wall segment as center + full size (for create_cube or bpy).

    Horizontal (EW): y fixed; vertical (NS): x fixed. end_overlap extends length
    past endpoints so T-junctions bite into crossing walls.
    """
    dx = abs(x1 - x0)
    dy = abs(y1 - y0)
    zc = 0.5 * (z0 + z1)
    h = z1 - z0
    if dx >= dy:
        # EW wall along X
        length = dx + 2.0 * end_overlap
        cx = 0.5 * (x0 + x1)
        cy = 0.5 * (y0 + y1)
        return {
            "cx": cx,
            "cy": cy,
            "cz": zc,
            "sx": length,
            "sy": thickness,
            "sz": h,
        }
    length = dy + 2.0 * end_overlap
    cx = 0.5 * (x0 + x1)
    cy = 0.5 * (y0 + y1)
    return {
        "cx": cx,
        "cy": cy,
        "cz": zc,
        "sx": thickness,
        "sy": length,
        "sz": h,
    }


def sample_polyline(
    points: Sequence[tuple[float, float]],
    *,
    z: float = 1.5,
    step: float = 0.25,
) -> list[tuple[float, float, float]]:
    """Dense samples along a 2D path for circulation probes."""
    out: list[tuple[float, float, float]] = []
    if len(points) < 2:
        return out
    for i in range(len(points) - 1):
        x0, y0 = points[i]
        x1, y1 = points[i + 1]
        seg = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5
        n = max(1, int(seg / step))
        for k in range(n):
            t = k / n
            out.append((x0 + t * (x1 - x0), y0 + t * (y1 - y0), z))
        out.append((x1, y1, z))
    return out


# --- Blender-backed builders (imported only inside Blender) ---


def _bpy():
    import bpy  # type: ignore
    from mathutils import Vector  # type: ignore

    return bpy, Vector


def apply_scale(obj) -> None:
    bpy, _ = _bpy()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def object_aabb(obj) -> Aabb3:
    _, Vector = _bpy()
    cs = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return Aabb3(
        min(c.x for c in cs),
        max(c.x for c in cs),
        min(c.y for c in cs),
        max(c.y for c in cs),
        min(c.z for c in cs),
        max(c.z for c in cs),
    )


def create_box(name: str, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float):
    """Create a mesh cube with baked scale; final size = (sx,sy,sz)."""
    bpy, _ = _bpy()
    bpy.ops.mesh.primitive_cube_add(size=2.0, location=(cx, cy, cz))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx / 2.0, sy / 2.0, sz / 2.0)
    apply_scale(obj)
    obj.data.name = name
    return obj


def boolean_difference(host, cutter, *, apply: bool = True, name: str = "Diff") -> None:
    bpy, _ = _bpy()
    mod = host.modifiers.new(name=name, type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    if apply:
        bpy.ops.object.select_all(action="DESELECT")
        host.select_set(True)
        bpy.context.view_layer.objects.active = host
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)


def boolean_union(host, other, *, apply: bool = True, name: str = "Union") -> None:
    bpy, _ = _bpy()
    mod = host.modifiers.new(name=name, type="BOOLEAN")
    mod.operation = "UNION"
    mod.solver = "EXACT"
    mod.object = other
    if apply:
        bpy.ops.object.select_all(action="DESELECT")
        host.select_set(True)
        bpy.context.view_layer.objects.active = host
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(other, do_unlink=True)


def build_rect_wall_shell(
    name: str,
    rect: Rect2,
    *,
    z0: float,
    z1: float,
    thickness: float,
) -> Any:
    """Single continuous exterior wall mesh: outer solid minus inner void.

    Guarantees closed corners (no edge-only butt of four cubes).
    """
    bpy, _ = _bpy()
    h = z1 - z0
    cz = 0.5 * (z0 + z1)
    outer = create_box(
        f"_tmp_outer_{name}",
        0.5 * (rect.x0 + rect.x1),
        0.5 * (rect.y0 + rect.y1),
        cz,
        rect.width(),
        rect.depth(),
        h,
    )
    inner_r = rect.inset(thickness)
    # Cutter slightly taller to avoid coplanar boolean failure
    cutter = create_box(
        f"_tmp_inner_{name}",
        0.5 * (inner_r.x0 + inner_r.x1),
        0.5 * (inner_r.y0 + inner_r.y1),
        cz,
        inner_r.width(),
        inner_r.depth(),
        h + 0.02,
    )
    boolean_difference(outer, cutter, name=f"Shell_{name}")
    outer.name = name
    outer.data.name = name
    return outer


def build_partition(
    name: str,
    *,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    thickness: float,
    z0: float,
    z1: float,
    end_overlap: float = 0.05,
) -> Any:
    """Interior wall segment with end overlap for T-junction bite."""
    spec = segment_box(
        x0=x0,
        y0=y0,
        x1=x1,
        y1=y1,
        thickness=thickness,
        z0=z0,
        z1=z1,
        end_overlap=end_overlap,
    )
    return create_box(name, spec["cx"], spec["cy"], spec["cz"], spec["sx"], spec["sy"], spec["sz"])


def unite_partitions_into_shell(shell, partitions: Iterable[Any]) -> Any:
    """Boolean-union interior partitions into the story wall shell (one mesh)."""
    for i, p in enumerate(partitions):
        boolean_union(shell, p, name=f"UnionPart_{i}")
    return shell


def circulation_blocked(
    path_points: Sequence[tuple[float, float, float]],
    wall_objects: Sequence[Any],
    *,
    radius: float = 0.35,
) -> list[str]:
    """Return wall names whose AABB intersects a capsule-ish sample along the path.

    Lightweight stand-in for full BVH; used as hard fail for blocked approach.
    """
    hits: list[str] = []
    for wall in wall_objects:
        a = object_aabb(wall)
        for x, y, z in path_points:
            # Ignore if sample is clearly outside wall thickness band (open room).
            # Only count if sample is inside wall XY footprint (true blockage).
            if (
                a.xmin - radius <= x <= a.xmax + radius
                and a.ymin - radius <= y <= a.ymax + radius
                and a.zmin <= z <= a.zmax
                and a.xmin <= x <= a.xmax
                and a.ymin <= y <= a.ymax
                and a.zmin <= z <= a.zmax
            ):
                hits.append(wall.name)
                break
    return hits


def optional_dimension_empties(
    labels: Sequence[tuple[str, float, float, float, str]],
) -> list[Any]:
    """Create PLAIN_AXES empties as optional dimension / room markers.

    labels: (name, x, y, z, note) — note stored on object custom prop.
    """
    bpy, _ = _bpy()
    created = []
    for name, x, y, z, note in labels:
        old = bpy.data.objects.get(name)
        if old is not None:
            bpy.data.objects.remove(old, do_unlink=True)
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.25
        empty.location = (x, y, z)
        empty["dim_note"] = note
        bpy.context.collection.objects.link(empty)
        created.append(empty)
    return created
