"""Plan↔mesh dimension audit (±1 cm default) — EP-003.

Pure helpers (no bpy). Compare plan footprint / named extents to measured
world AABBs. Undeclared insets fail; declared ``slab_inset_m`` / ``tolerance_m``
are honored.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from integrations.blender.wall_continuity import Aabb3, Rect2, footprint_delta


def _rect_from_plan_footprint(plan: Mapping[str, Any]) -> Rect2 | None:
    fp = plan.get("footprint") or plan.get("envelope") or plan.get("plan_footprint")
    if isinstance(fp, Mapping):
        if all(k in fp for k in ("x0", "x1", "y0", "y1")):
            return Rect2(float(fp["x0"]), float(fp["x1"]), float(fp["y0"]), float(fp["y1"]))
        if all(k in fp for k in ("width", "depth")):
            # Centered at origin unless origin given
            ox = float(fp.get("origin_x", 0.0))
            oy = float(fp.get("origin_y", 0.0))
            w = float(fp["width"])
            d = float(fp["depth"])
            return Rect2(ox - w / 2.0, ox + w / 2.0, oy - d / 2.0, oy + d / 2.0)
    # Flat keys
    if all(k in plan for k in ("x0", "x1", "y0", "y1")):
        return Rect2(float(plan["x0"]), float(plan["x1"]), float(plan["y0"]), float(plan["y1"]))
    if "width_m" in plan and "depth_m" in plan:
        w = float(plan["width_m"])
        d = float(plan["depth_m"])
        return Rect2(-w / 2.0, w / 2.0, -d / 2.0, d / 2.0)
    return None


def apply_declared_inset(rect: Rect2, inset_m: float) -> Rect2:
    """Shrink plan rect by declared slab inset (symmetric)."""
    if inset_m <= 0:
        return rect
    return rect.inset(inset_m)


def audit_footprint(
    plan: Mapping[str, Any],
    mesh: Aabb3,
    *,
    default_tol_m: float = 0.01,
) -> dict[str, Any]:
    """Audit one mesh AABB against plan footprint (±tol).

    Plan may declare:
    - ``tolerance_m`` — override default 0.01 m
    - ``slab_inset_m`` — expected shrink vs outer footprint (must be declared)
    """
    rect = _rect_from_plan_footprint(plan)
    if rect is None:
        return {
            "ok": False,
            "error": "missing_plan_footprint",
            "tol_m": default_tol_m,
        }
    tol = float(plan.get("tolerance_m", default_tol_m))
    inset = float(plan.get("slab_inset_m", 0.0))
    expected = apply_declared_inset(rect, inset)
    report = footprint_delta(mesh, expected, tol_m=tol)
    report["declared_slab_inset_m"] = inset
    report["outer_plan"] = {
        "x0": rect.x0,
        "x1": rect.x1,
        "y0": rect.y0,
        "y1": rect.y1,
    }
    # Detect silent inset: mesh smaller than outer plan beyond tol but inset undeclared
    silent = False
    if inset <= 0:
        outer = footprint_delta(mesh, rect, tol_m=tol)
        if not outer["ok"]:
            # Smaller envelope with no declared inset → fail as undeclared_inset
            dx = outer["delta_m"]["dx"]
            dy = outer["delta_m"]["dy"]
            if dx < -tol or dy < -tol:
                silent = True
                report["ok"] = False
                report["undeclared_inset"] = True
                report["outer_delta_m"] = outer["delta_m"]
    report["silent_undeclared_inset"] = silent
    return report


def audit_named_extents(
    plan: Mapping[str, Any],
    measured: Mapping[str, Aabb3],
    *,
    default_tol_m: float = 0.01,
) -> dict[str, Any]:
    """Audit plan ``audited_dimensions`` entries against measured AABBs.

    Each entry: ``{ "id": "L0_FloorSlab", "x0", "x1", "y0", "y1" }`` or width/depth.
    """
    tol = float(plan.get("tolerance_m", default_tol_m))
    entries = plan.get("audited_dimensions") or []
    results: list[dict[str, Any]] = []
    all_ok = True
    if not isinstance(entries, Sequence):
        return {"ok": False, "error": "audited_dimensions_not_list", "items": []}
    for entry in entries:
        if not isinstance(entry, Mapping):
            continue
        eid = str(entry.get("id") or entry.get("name") or "")
        mesh = measured.get(eid)
        if mesh is None:
            results.append({"id": eid, "ok": False, "error": "missing_mesh"})
            all_ok = False
            continue
        if all(k in entry for k in ("x0", "x1", "y0", "y1")):
            rect = Rect2(
                float(entry["x0"]),
                float(entry["x1"]),
                float(entry["y0"]),
                float(entry["y1"]),
            )
        elif "width" in entry and "depth" in entry:
            cx = float(entry.get("cx", 0.0))
            cy = float(entry.get("cy", 0.0))
            w = float(entry["width"])
            d = float(entry["depth"])
            rect = Rect2(cx - w / 2.0, cx + w / 2.0, cy - d / 2.0, cy + d / 2.0)
        else:
            results.append({"id": eid, "ok": False, "error": "bad_entry"})
            all_ok = False
            continue
        item_tol = float(entry.get("tolerance_m", tol))
        r = footprint_delta(mesh, rect, tol_m=item_tol)
        r["id"] = eid
        results.append(r)
        if not r["ok"]:
            all_ok = False
    return {"ok": all_ok, "tol_m": tol, "items": results}


def build_dimension_audit_report(
    plan: Mapping[str, Any],
    *,
    footprint_mesh: Aabb3 | None = None,
    named_meshes: Mapping[str, Aabb3] | None = None,
    default_tol_m: float = 0.01,
) -> dict[str, Any]:
    """Combine footprint + named audits into ``dimension_audit.json`` payload."""
    report: dict[str, Any] = {
        "tol_m_default": default_tol_m,
        "ok": True,
        "fails": [],
    }
    if footprint_mesh is not None:
        fp = audit_footprint(plan, footprint_mesh, default_tol_m=default_tol_m)
        report["footprint"] = fp
        if not fp.get("ok", False):
            report["ok"] = False
            if fp.get("undeclared_inset"):
                report["fails"].append("undeclared_slab_inset")
            elif fp.get("error"):
                report["fails"].append(str(fp["error"]))
            else:
                report["fails"].append("footprint_delta_exceeds_tol")
    if named_meshes is not None and plan.get("audited_dimensions"):
        named = audit_named_extents(plan, named_meshes, default_tol_m=default_tol_m)
        report["named"] = named
        if not named.get("ok", False):
            report["ok"] = False
            report["fails"].append("named_dimension_delta_exceeds_tol")
    return report
