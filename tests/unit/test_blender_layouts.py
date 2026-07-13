"""Unit tests for precise architectural layout composers (EP-001 shell path)."""

from __future__ import annotations

from integrations.blender.layouts import low_rise_duplex_steps, precise_villa_steps


def test_precise_villa_uses_wall_shell_not_perimeter_cubes() -> None:
    steps, required = precise_villa_steps(blend_path=r"C:\tmp\villa.blend")
    ops = [op for op, _ in steps]
    assert "create_housing_complex" not in ops
    assert "create_rect_wall_shell" in ops
    assert "create_wall_partition" in ops
    assert ops.count("carve_opening") >= 8
    assert "WallShell" in required
    assert "WallSouth" not in required
    cube_names = [p.get("name") for op, p in steps if op == "create_cube"]
    assert "WallSouth" not in cube_names
    assert "FloorLiving" not in cube_names
    assert steps[-1][0] == "save"


def test_precise_villa_legacy_cube_flag() -> None:
    steps, required = precise_villa_steps(blend_path=r"C:\tmp\villa.blend", use_wall_shell=False)
    ops = [op for op, _ in steps]
    assert "create_rect_wall_shell" not in ops
    assert "WallSouth" in required
    cube_names = [p.get("name") for op, p in steps if op == "create_cube"]
    assert "WallSouth" in cube_names


def test_low_rise_shell_path() -> None:
    steps, required = low_rise_duplex_steps(blend_path=r"C:\tmp\duplex.blend")
    ops = [op for op, _ in steps]
    assert "create_housing_complex" not in ops
    assert "create_rect_wall_shell" in ops
    assert "L0_WallShell" in required
    assert "L1_WallShell" in required
    assert "StairFlight" in required
    names = [p.get("name") for op, p in steps if op == "create_cube"]
    assert "L0_WallSouth" not in names
