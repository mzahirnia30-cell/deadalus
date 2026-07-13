"""Unit tests for EP-003 plan↔mesh dimension audit (±1 cm)."""

from __future__ import annotations

from integrations.blender.dimension_audit import (
    audit_footprint,
    build_dimension_audit_report,
)
from integrations.blender.wall_continuity import Aabb3


def test_seeded_2cm_drift_fails() -> None:
    plan = {"footprint": {"x0": -5.0, "x1": 5.0, "y0": -4.0, "y1": 4.0}}
    # Mesh 2 cm short on each side of width (9.96 vs 10)
    mesh = Aabb3(-4.98, 4.98, -4.0, 4.0, 0.0, 0.15)
    r = audit_footprint(plan, mesh)
    assert r["ok"] is False
    assert r.get("silent_undeclared_inset") is True or abs(r["delta_m"]["dx"]) > 0.01


def test_declared_inset_passes() -> None:
    plan = {
        "footprint": {"x0": -5.0, "x1": 5.0, "y0": -4.0, "y1": 4.0},
        "slab_inset_m": 0.02,
        "tolerance_m": 0.01,
    }
    # Outer 10×8, inset 0.02 → expected 9.96×7.96
    mesh = Aabb3(-4.98, 4.98, -3.98, 3.98, 0.0, 0.15)
    r = audit_footprint(plan, mesh)
    assert r["ok"] is True
    assert r["declared_slab_inset_m"] == 0.02


def test_exact_match_passes() -> None:
    plan = {"width_m": 10.0, "depth_m": 8.0}
    mesh = Aabb3(-5.0, 5.0, -4.0, 4.0, 0.0, 0.15)
    report = build_dimension_audit_report(plan, footprint_mesh=mesh)
    assert report["ok"] is True
    assert report["fails"] == []
