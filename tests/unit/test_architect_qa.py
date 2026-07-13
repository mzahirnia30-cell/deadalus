"""Unit tests for EP-002 fail-closed architect visual QA status contract."""

from __future__ import annotations

from integrations.blender.architect_qa import (
    ARCHITECT_PASS,
    BLOCKED,
    GEOMETRIC_OK,
    LEGACY_INVENTORY_ONLY,
    FAILED,
    build_qa_summary,
    camera_cheat_flags,
    classify_qa_status,
)


def test_inventory_only_cannot_equal_architect_pass() -> None:
    status = classify_qa_status(
        geometric_ok=True,
        legacy_inventory_only=True,
        human_png_checked=True,
    )
    assert status == LEGACY_INVENTORY_ONLY
    assert status != ARCHITECT_PASS
    summary = build_qa_summary(
        geometric_ok=True,
        legacy_inventory_only=True,
        human_png_checked=True,
    )
    assert summary["architect_pass"] is False
    assert summary["all_ok"] is False
    assert summary["status"] == LEGACY_INVENTORY_ONLY


def test_hide_stair_wall_on_approach_blocks() -> None:
    cheats = camera_cheat_flags(
        {
            "stair_approach": {
                "view_kind": "approach",
                "hide_stair_wall": True,
                "hide": [],
            }
        }
    )
    assert any("hide_stair_wall:stair_approach" in c for c in cheats)
    status = classify_qa_status(geometric_ok=True, camera_cheats=cheats, human_png_checked=True)
    assert status == BLOCKED


def test_hide_defining_wall_on_approach_is_cheat() -> None:
    cheats = camera_cheat_flags(
        {
            "stair_approach": {
                "view_kind": "approach",
                "hide": ["L0_WallSouth", "Roof"],
            }
        }
    )
    assert any("L0_WallSouth" in c for c in cheats)
    assert not any(c.endswith(":Roof") for c in cheats)


def test_roof_hygiene_on_plan_not_cheat() -> None:
    cheats = camera_cheat_flags(
        {
            "top_plan": {
                "view_kind": "plan",
                "hide": ["Roof"],
                "hide_stair_wall": False,
            }
        }
    )
    assert cheats == []


def test_architect_pass_requires_human_png() -> None:
    assert classify_qa_status(geometric_ok=True, human_png_checked=False) == GEOMETRIC_OK
    assert (
        classify_qa_status(geometric_ok=True, human_png_checked=True) == ARCHITECT_PASS
    )


def test_geometric_fail_is_failed() -> None:
    assert classify_qa_status(geometric_ok=False) == FAILED
    summary = build_qa_summary(geometric_ok=False, fails=["approach_blocked"])
    assert summary["status"] == FAILED
    assert summary["architect_pass"] is False
    assert summary["all_ok"] is False
