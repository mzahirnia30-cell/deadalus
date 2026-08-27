#!/usr/bin/env python3
"""DAEDALUS BIM Studio - Push to Revit.

Runs the full pipeline and pushes the generated plan to Revit
via the MCP TCP bridge (port 8080).

Prerequisites:
  1. Revit 2026 must be running
  2. RevitCortex or similar MCP plugin active on port 8080
  3. KAKTUS families in deadalus/revit-families/

Usage:
    python examples/push_to_revit.py              # staged push (4 passes)
    python examples/push_to_revit.py --dry-run    # generate code only, don't send
    python examples/push_to_revit.py --code-only  # print C# code to stdout
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from daedalus_bim.models import (
    SiteBoundary, Point, RoomRequirement, ZoneType, PrivacyLevel, Orientation, Level,
)
from daedalus_bim.pritzker.analyzer import PritzkerAnalyzer
from daedalus_bim.big.diagrams import BIGDiagramEngine
from daedalus_bim.program import ProgramScheduler
from daedalus_bim.plan_solver import PlanSolverV3
from daedalus_bim.facade.generator import FacadeGenerator
from daedalus_bim.code.iran import IranBuildingCode
from daedalus_bim.revit.connector import RevitConnector


def step(n, title):
    print()
    print(">> Step %d: %s" % (n, title))
    print("-" * 40)


def build_plan():
    """Run the full design pipeline and return the FloorPlan."""
    # Site
    site = SiteBoundary([
        Point(0, 0), Point(22, 0), Point(19, 15), Point(2, 15),
    ])
    rooms = [
        RoomRequirement("Foyer",    ZoneType.FOYER,      6,  8,   2.5, 2.5, PrivacyLevel.PUBLIC,    [Orientation.SOUTH], True,  ["Living"]),
        RoomRequirement("Living",   ZoneType.LIVING,     18, 24,   4.0, 4.5, PrivacyLevel.PUBLIC,    [Orientation.SOUTH], True,  ["Dining", "Foyer"]),
        RoomRequirement("Dining",   ZoneType.DINING,     12, 16,   3.5, 3.5, PrivacyLevel.PUBLIC,    [Orientation.SOUTH], True,  ["Living", "Kitchen"]),
        RoomRequirement("Kitchen",  ZoneType.KITCHEN,    10, 14,   3.0, 3.5, PrivacyLevel.SEMI_PRIVATE, [Orientation.EAST], True,  ["Dining"]),
        RoomRequirement("Guest",    ZoneType.BEDROOM,    12, 16,   3.5, 4.0, PrivacyLevel.PUBLIC,    [Orientation.WEST],  True,  ["BathG"]),
        RoomRequirement("BathG",    ZoneType.BATHROOM,    4,  5,   2.0, 2.0, PrivacyLevel.PRIVATE,   [],                 True,  ["Guest"]),
        RoomRequirement("Master",   ZoneType.BEDROOM,    16, 22,   4.0, 4.5, PrivacyLevel.PRIVATE,   [Orientation.SOUTH], True,  ["BathM", "Closet"]),
        RoomRequirement("BathM",    ZoneType.BATHROOM,    6,  8,   2.5, 2.5, PrivacyLevel.PRIVATE,   [],                 True,  ["Master"]),
        RoomRequirement("Closet",   ZoneType.CLOSET,      3,  4,   1.5, 2.0, PrivacyLevel.PRIVATE,   [],                 False, ["Master"]),
        RoomRequirement("Bed2",     ZoneType.BEDROOM,    12, 15,   3.5, 3.5, PrivacyLevel.PRIVATE,   [Orientation.NORTH], True,  ["Bath2"]),
        RoomRequirement("Bed3",     ZoneType.BEDROOM,    12, 15,   3.5, 3.5, PrivacyLevel.PRIVATE,   [Orientation.NORTH], True,  ["Bath2"]),
        RoomRequirement("Bath2",    ZoneType.BATHROOM,    4,  5,   2.0, 2.0, PrivacyLevel.PRIVATE,   [],                 True,  ["Bed2", "Bed3"]),
    ]

    # BIG diagram
    engine = BIGDiagramEngine()
    diagram = engine.generate_diagram("Villa Ando", site, strategy="carve", height=7.2, courtyard_ratio=0.3)
    diagram_result = diagram.result

    # Program
    levels = [Level("Ground", 0, 0), Level("First", 3000, 1)]
    scheduler = ProgramScheduler()
    allocation = scheduler.allocate(rooms, diagram_result, levels)

    # Plan
    adjacencies = []
    for r in rooms:
        for adj in r.adjacent_to:
            adjacencies.append((r.name, adj, "strong"))
    solver = PlanSolverV3()
    plan = solver.solve_allocation(allocation, diagram_result, adjacencies)

    return plan, site, rooms


def main():
    dry_run = "--dry-run" in sys.argv
    code_only = "--code-only" in sys.argv

    print("=" * 60)
    print("  DAEDALUS BIM Studio - Push to Revit")
    print("=" * 60)

    # Build the plan
    step(1, "Building plan from pipeline...")
    plan, site, rooms = build_plan()
    print("  Rooms: %d  Walls: %d  Doors: %d  Windows: %d  Grids: %d" % (
        len(plan.rooms), len(plan.walls), len(plan.doors),
        len(plan.windows), len(plan.grids)))

    # Generate code
    connector = RevitConnector()

    if code_only:
        step(2, "Generated C# code:")
        print()
        print(connector.get_code(plan, stage="all"))
        return

    if dry_run:
        step(2, "Dry run - generating code for each stage:")
        for stage in ["levels_grids", "walls_floors", "doors_windows", "rooms"]:
            code = connector.get_code(plan, stage=stage)
            n_lines = len(code.strip().split("\n"))
            print("  %-20s  %d lines" % (stage, n_lines))
        print()
        print("  Use --code-only to see the full C# code")
        print("  Remove --dry-run to push to Revit")
        return

    # Test connection
    step(2, "Testing Revit connection...")
    if not connector.test_connection():
        print("  FAILED: Cannot connect to Revit MCP on port 8080")
        print("  Make sure Revit is running with MCP plugin active")
        sys.exit(1)
    print("  Connected!")

    # Push in stages
    step(3, "Pushing to Revit (4 stages)...")
    results = connector.push_plan(plan, staged=True)

    all_ok = True
    for r in results:
        stage = r.get("stage", "?")
        ok = r.get("success", False)
        result = r.get("result", "")
        error = r.get("error", "")
        icon = "OK" if ok else "FAIL"
        print("  [%s] %-20s  %s" % (icon, stage, result[:80] if ok else error[:80]))
        if not ok:
            all_ok = False

    # Summary
    print()
    print("=" * 60)
    if all_ok:
        print("  PUSH COMPLETE - All stages succeeded")
    else:
        print("  PUSH PARTIAL - Some stages failed (check errors above)")
    print("  Rooms: %d  Walls: %d" % (len(plan.rooms), len(plan.walls)))
    print("=" * 60)


if __name__ == "__main__":
    main()
