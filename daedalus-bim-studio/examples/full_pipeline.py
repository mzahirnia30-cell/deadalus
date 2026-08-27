#!/usr/bin/env python3
"""DAEDALUS BIM Studio - Full Pipeline Demo.

Runs the complete architectural design pipeline:
  1) Define a trapezoidal site + room list
  2) Pritzker analyze -> DesignDNA
  3) BIG diagram generation (carve strategy)
  4) Program scheduling -> floor assignments
  5) Plan solving -> FloorPlan
  6) Facade generation
  7) Iran code compliance check
  8) Export results to JSON

Usage:
    python examples/full_pipeline.py
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from daedalus_bim.models import (
    SiteBoundary, Point, RoomRequirement, ZoneType, PrivacyLevel, Orientation,
    Level,
)
from daedalus_bim.pritzker.analyzer import PritzkerAnalyzer
from daedalus_bim.big.diagrams import BIGDiagramEngine
from daedalus_bim.program import ProgramScheduler
from daedalus_bim.plan_solver import PlanSolverV3
from daedalus_bim.facade.generator import FacadeGenerator
from daedalus_bim.code.iran import IranBuildingCode, suggest_fixes


def print_header(title: str):
    width = 60
    print()
    print("=" * width)
    print("  " + title)
    print("=" * width)


def print_step(n: int, title: str):
    print()
    print(">> Step %d: %s" % (n, title))
    print("-" * 40)


# Step 1: Define site + rooms

def step1_define_site():
    print_step(1, "Define Site + Rooms")

    site = SiteBoundary([
        Point(0, 0),
        Point(22, 0),
        Point(19, 15),
        Point(2, 15),
    ])
    print("  Site area: %.1f m2" % site.area)
    print("  Vertices: %s" % [(v.x, v.y) for v in site.vertices])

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
    print("  Rooms: %d" % len(rooms))
    for r in rooms:
        print("    %-10s  %-12s  %4.0fm2  %s" % (r.name, r.zone_type.value, r.target_area, r.privacy.value))

    return site, rooms


# Step 2: Pritzker Analysis

def step2_pritzker_analysis(site, rooms):
    print_step(2, "Pritzker Analysis -> DesignDNA")

    analyzer = PritzkerAnalyzer()
    site_analysis = analyzer.analyze_site(site, climate="temperate")
    program_analysis = analyzer.analyze_program(rooms)
    dna = analyzer.generate_design_dna(site_analysis, program_analysis, architect="Ando")

    print("  Site area:       %.1f m2" % site_analysis.area)
    print("  Aspect ratio:    %.2f" % site_analysis.aspect_ratio)
    print("  Orientation:     %s" % site_analysis.orientation)
    print("  Total program:   %.0f m2" % program_analysis.total_area)
    print("  Room count:      %d" % program_analysis.room_count)
    print("  DNA name:        %s" % dna.name)
    print("  DNA total score: %.3f" % dna.total_score)
    print("  DNA avg score:   %.3f" % dna.average_score)

    top3 = dna.top_principles(3)
    print("  Top 3 principles:")
    for ps in top3:
        print("    %-25s  score=%.2f  weight=%.2f  weighted=%.3f" % (
            ps.principle.value, ps.score, ps.weight, ps.weighted_score))

    return dna


# Step 3: BIG Diagram

def step3_big_diagram(site):
    print_step(3, "BIG Diagram Generation (carve)")

    engine = BIGDiagramEngine()
    diagram = engine.generate_diagram(
        name="Villa Ando",
        site=site,
        strategy="carve",
        height=7.2,
        courtyard_ratio=0.3,
        position="center",
    )
    result = diagram.result
    print("  Strategy:    carve (courtyard)")
    print("  Height:      7.2 m (2 floors)")
    print("  Volumes:     %d" % result.num_volumes)
    print("  Courtyards:  %d" % len(result.courtyards))
    print("  Terraces:    %d" % len(result.terraces))
    print("  Green roof:  %s" % result.green_roof)
    print("  Description: %s" % result.description)

    for i, vol in enumerate(result.volumes):
        print("    Volume %d: (%.1f, %.1f) %.1fx%.1fx%.1fm" % (
            i, vol.x, vol.y, vol.width, vol.depth, vol.height))
    for j, court in enumerate(result.courtyards):
        print("    Courtyard %d: (%.1f, %.1f) %.1fx%.1fm" % (
            j, court.x, court.y, court.width, court.height))

    return diagram, result


# Step 4: Program Scheduling

def step4_program_scheduling(rooms, diagram_result):
    print_step(4, "Program Scheduling -> Floor Assignments")

    levels = [
        Level("Ground", 0, 0),
        Level("First", 3000, 1),
    ]

    scheduler = ProgramScheduler()
    allocation = scheduler.allocate(rooms, diagram_result, levels)

    print("  Floors:       %d" % allocation.num_floors)
    print("  Placed:       %d/%d" % (allocation.num_placed, len(rooms)))
    print("  Unplaced:     %d" % len(allocation.unplaced))
    print("  Utilization:  %.0f%%" % (allocation.utilization * 100))
    print("  Total area:   %.0f m2" % allocation.total_area)

    for fa in allocation.floors:
        room_names = [r.name for r in fa.rooms]
        print("    Floor %d (%s): %d rooms -- %s" % (
            fa.floor_index, fa.floor_name, len(fa.rooms), room_names))
        print("      available=%.0fm2  used=%.0fm2  util=%.0f%%" % (
            fa.available_area, fa.used_area, fa.utilization * 100))

    if allocation.unplaced:
        print("  WARNING: Unplaced rooms:")
        for r in allocation.unplaced:
            print("    %s (%sm2)" % (r.name, r.target_area))

    return allocation, levels


# Step 5: Plan Solving

def step5_plan_solving(allocation, diagram_result, rooms):
    print_step(5, "Plan Solving -> FloorPlan")

    adjacencies = []
    for r in rooms:
        for adj in r.adjacent_to:
            adjacencies.append((r.name, adj, "strong"))

    solver = PlanSolverV3()
    plan = solver.solve_allocation(allocation, diagram_result, adjacencies)

    print("  Rooms placed: %d" % len(plan.rooms))
    print("  Walls:        %d" % len(plan.walls))
    print("  Floors:       %d" % len(plan.floors))
    print("  Doors:        %d" % len(plan.doors))
    print("  Windows:      %d" % len(plan.windows))
    print("  Grids:        %d" % len(plan.grids))
    print("  Levels:       %d" % len(plan.levels))

    for room in plan.rooms:
        print("    %-10s  floor=%d  pos=(%.1f,%.1f)  size=%.1fx%.1fm  area=%.1fm2" % (
            room.name, room.floor, room.rect.x, room.rect.y,
            room.rect.width, room.rect.height, room.area))

    return plan


# Step 6: Facade Generation

def step6_facade(plan, dna):
    print_step(6, "Facade Generation")

    gen = FacadeGenerator()
    facade = gen.generate(plan, dna=dna, facade_orientation="south")

    print("  Strategy:     %s" % facade.strategy.value)
    print("  Panels:       %d" % facade.panel_count)
    print("  Total area:   %.1f m2" % facade.total_area)
    print("  Description:  %s" % facade.description)
    print("  Curves:       %d" % len(facade.curves))
    print("  Materials:    %s" % [m.name for m in facade.materials])

    print("  Parametric controls:")
    for ctrl in facade.controls:
        print("    %-20s  value=%.2f  range=[%.1f, %.1f]" % (
            ctrl.name, ctrl.value, ctrl.min_val, ctrl.max_val))

    return facade


# Step 7: Iran Building Code Compliance

def step7_compliance(plan, site):
    print_step(7, "Iran Building Code Compliance")

    code = IranBuildingCode(zone="residential_mid")
    report = code.check_compliance(plan, site)

    status = "PASS" if report.is_compliant else "FAIL"
    print("  Compliant:    %s" % status)
    print("  Score:        %.0f%%" % (report.score * 100))
    print("  Total checks: %d" % report.total_checked)
    print("  Passed:       %d" % report.total_passed)
    print("  Violations:   %d" % report.total_violations)
    print("  Critical:     %d" % report.critical_count)
    print("  Warnings:     %d" % report.warning_count)

    if report.violations:
        print()
        print("  Violations:")
        for v in report.violations:
            tag = "[!]" if v.severity.value == "critical" else "[~]" if v.severity.value == "warning" else "[i]"
            print("    %s [%s] %s: %s" % (tag, v.severity.value, v.room_name, v.message))

        fixes = suggest_fixes(report)
        print()
        print("  Suggested fixes:")
        for f in fixes:
            auto = "AUTO" if f.auto_fixable else "MANUAL"
            print("    [%s] %s" % (auto, f.suggestion))
    else:
        print("  OK: No violations found!")

    return report


# Step 8: Export to JSON

def step8_export(plan, facade, report, output_path: Path):
    print_step(8, "Export to JSON -> %s" % output_path.name)

    data = {
        "pipeline": "DAEDALUS BIM Studio v0.1.0",
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "plan": plan.to_dict(),
        "facade": {
            "strategy": facade.strategy.value,
            "panel_count": facade.panel_count,
            "total_area": round(facade.total_area, 1),
            "curves": len(facade.curves),
            "materials": [m.name for m in facade.materials],
            "controls": {c.name: round(c.value, 3) for c in facade.controls},
        },
        "compliance": report.to_dict(),
    }

    output_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    size_kb = output_path.stat().st_size / 1024
    print("  Written: %s (%.1f KB)" % (output_path, size_kb))
    print("  Keys: %s" % list(data.keys()))
    return data


# Main

def main():
    print_header("DAEDALUS BIM Studio - Full Pipeline Demo")
    start = time.time()

    site, rooms = step1_define_site()
    dna = step2_pritzker_analysis(site, rooms)
    diagram, diagram_result = step3_big_diagram(site)
    allocation, levels = step4_program_scheduling(rooms, diagram_result)
    plan = step5_plan_solving(allocation, diagram_result, rooms)
    facade = step6_facade(plan, dna)
    report = step7_compliance(plan, site)

    output = Path(__file__).resolve().parent / "output.json"
    step8_export(plan, facade, report, output)

    elapsed = time.time() - start
    print_header("Pipeline Complete")
    print("  Total time: %.2fs" % elapsed)
    print("  Output:     %s" % output)
    print("  Rooms:      %d" % len(plan.rooms))
    print("  Walls:      %d" % len(plan.walls))
    print("  Facade:     %d panels (%s)" % (facade.panel_count, facade.strategy.value))
    status = "PASS" if report.is_compliant else "FAIL"
    print("  Compliant:  %s (%.0f%%)" % (status, report.score * 100))


if __name__ == "__main__":
    main()
