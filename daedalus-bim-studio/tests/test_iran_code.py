"""DAEDALUS BIM Studio - Iran Building Code Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))

import pytest
from daedalus_bim.models import (
    FloorPlan, SiteBoundary, RoomPlacement, RoomRequirement,
    Rect, Point, Wall, Floor, Door, Window, Level, Grid,
    ZoneType, PrivacyLevel, Orientation,
)
from daedalus_bim.code.iran import (
    IranBuildingCode, ComplianceReport, Violation, ViolationType,
    Severity, FixSuggestion, suggest_fixes,
    MIN_ROOM_AREA, MIN_ROOM_WIDTH, MIN_CEILING_HEIGHT_RESIDENTIAL,
    DEFAULT_SETBACKS, MIN_WINDOW_TO_FLOOR_RATIO, MIN_CORRIDOR_WIDTH,
    PARKING_AREA_PER_CAR, FAR_LIMITS, MAX_COVERAGE_RATIO,
)


# ──────────────────────────────────────────────────────────
#  Fixtures
# ──────────────────────────────────────────────────────────

@pytest.fixture
def site():
    """20m x 15m rectangular site."""
    return SiteBoundary([Point(0, 0), Point(20, 0), Point(20, 15), Point(0, 15)])


@pytest.fixture
def code():
    """Default Iran Building Code checker."""
    return IranBuildingCode()


def _make_room(name, zone, x, y, w, h, floor=0, needs_window=True):
    """Helper to create a RoomPlacement."""
    req = RoomRequirement(
        name=name, zone_type=zone,
        min_area=w * h * 0.8, target_area=w * h,
        min_width=min(w, h) * 0.9, min_height=min(w, h) * 0.9,
        privacy=PrivacyLevel.PUBLIC if zone in (ZoneType.LIVING, ZoneType.DINING, ZoneType.FOYER) else PrivacyLevel.PRIVATE,
        preferred_orientation=[], needs_window=needs_window,
    )
    return RoomPlacement(requirement=req, rect=Rect(x, y, w, h), floor=floor)


def _make_plan(rooms, walls=None, floors=None, doors=None, windows=None, levels=None, site=None):
    """Helper to create a minimal FloorPlan."""
    if levels is None:
        levels = [Level("Ground", 0, 0), Level("First", 3000, 1)]
    if walls is None:
        walls = []
    if floors is None:
        floors = []
    if doors is None:
        doors = []
    if windows is None:
        windows = []
    if site is None:
        site = SiteBoundary([Point(0, 0), Point(20, 0), Point(20, 15), Point(0, 15)])
    return FloorPlan(
        site=site, levels=levels, rooms=rooms,
        walls=walls, floors=floors, doors=doors, windows=windows, grids=[],
    )


# ──────────────────────────────────────────────────────────
#  T1: Constants sanity
# ──────────────────────────────────────────────────────────
def test_constants_loaded():
    """All code constants are present and reasonable."""
    assert len(MIN_ROOM_AREA) >= 8
    assert len(MIN_ROOM_WIDTH) >= 5
    assert MIN_CEILING_HEIGHT_RESIDENTIAL == 2600
    assert MIN_WINDOW_TO_FLOOR_RATIO == 0.10
    assert MIN_CORRIDOR_WIDTH == 1.20
    assert len(PARKING_AREA_PER_CAR) >= 2
    assert len(FAR_LIMITS) >= 3
    assert MAX_COVERAGE_RATIO == 0.60


# ──────────────────────────────────────────────────────────
#  T2: Compliant plan passes
# ──────────────────────────────────────────────────────────
def test_compliant_plan(code, site):
    """A well-designed plan should pass with no critical violations."""
    rooms = [
        _make_room("Living", ZoneType.LIVING, 3, 3, 5, 5),
        _make_room("Dining", ZoneType.DINING, 9, 3, 4, 4),
        _make_room("Kitchen", ZoneType.KITCHEN, 14, 3, 4, 4),
        _make_room("Bedroom", ZoneType.BEDROOM, 3, 9, 4, 4),
    ]
    windows = [
        Window(Point(3, 3), width=1.8, height=1.4),
        Window(Point(9, 3), width=1.8, height=1.4),
        Window(Point(14, 3), width=1.8, height=1.4),
        Window(Point(3, 9), width=1.8, height=1.4),
    ]
    plan = _make_plan(rooms, windows=windows)
    report = code.check_compliance(plan, site)
    assert report.is_compliant
    assert report.score > 0.5


# ──────────────────────────────────────────────────────────
#  T3: Room too small
# ──────────────────────────────────────────────────────────
def test_room_too_small(code):
    """Living room smaller than 12m² should trigger ROOM_TOO_SMALL."""
    rooms = [_make_room("Tiny", ZoneType.LIVING, 0, 0, 2, 2)]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.ROOM_TOO_SMALL in types


# ──────────────────────────────────────────────────────────
#  T4: Room too narrow
# ──────────────────────────────────────────────────────────
def test_room_too_narrow(code):
    """Bedroom narrower than 3m should trigger ROOM_TOO_NARROW."""
    rooms = [_make_room("Narrow", ZoneType.BEDROOM, 0, 0, 6, 2)]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.ROOM_TOO_NARROW in types


# ──────────────────────────────────────────────────────────
#  T5: Ceiling too low
# ──────────────────────────────────────────────────────────
def test_ceiling_too_low(code):
    """Floor height < 2600mm should trigger CEILING_TOO_LOW."""
    levels = [Level("G", 0, 0), Level("F", 2400, 1)]
    rooms = [_make_room("Living", ZoneType.LIVING, 0, 0, 5, 5)]
    plan = _make_plan(rooms, levels=levels)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.CEILING_TOO_LOW in types


# ──────────────────────────────────────────────────────────
#  T6: Insufficient setbacks
# ──────────────────────────────────────────────────────────
def test_setback_insufficient(code, site):
    """Building too close to south boundary should fail."""
    rooms = [_make_room("Living", ZoneType.LIVING, 0, 0, 8, 5)]
    walls = [
        Wall(Point(0, 0), Point(8, 0)),
        Wall(Point(8, 0), Point(8, 5)),
        Wall(Point(8, 5), Point(0, 5)),
        Wall(Point(0, 5), Point(0, 0)),
    ]
    plan = _make_plan(rooms, walls=walls)
    report = code.check_compliance(plan, site)
    types = [v.type for v in report.violations]
    assert ViolationType.SETBACK_INSUFFICIENT in types


# ──────────────────────────────────────────────────────────
#  T7: Missing windows for lighting
# ──────────────────────────────────────────────────────────
def test_lighting_insufficient(code):
    """Room without windows should trigger LIGHTING_INSUFFICIENT."""
    rooms = [_make_room("Dark", ZoneType.LIVING, 0, 0, 5, 5, needs_window=True)]
    plan = _make_plan(rooms, windows=[])
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.LIGHTING_INSUFFICIENT in types


# ──────────────────────────────────────────────────────────
#  T8: Window area ratio check
# ──────────────────────────────────────────────────────────
def test_window_area_ratio(code):
    """Window too small relative to floor area should warn."""
    rooms = [_make_room("L", ZoneType.LIVING, 0, 0, 6, 6)]
    # Tiny window: 0.3 x 0.3 = 0.09 m² for 36m² room (need 3.6m²)
    windows = [Window(Point(0, 3), width=0.3, height=0.3)]
    plan = _make_plan(rooms, windows=windows)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.LIGHTING_INSUFFICIENT in types


# ──────────────────────────────────────────────────────────
#  T9: Corridor too narrow
# ──────────────────────────────────────────────────────────
def test_corridor_too_narrow(code):
    """Corridor < 1.2m should trigger CORRIDOR_TOO_NARROW."""
    rooms = [_make_room("Hall", ZoneType.CORRIDOR, 0, 0, 5, 1.0)]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.CORRIDOR_TOO_NARROW in types


# ──────────────────────────────────────────────────────────
#  T10: Parking missing
# ──────────────────────────────────────────────────────────
def test_parking_missing(code):
    """Large building without parking should trigger PARKING_MISSING."""
    # 300m² built area -> needs 3 parking (100m²/car)
    rooms = [_make_room("Living", ZoneType.LIVING, 0, 0, 10, 10)]
    floors = [Floor([Point(0, 0), Point(10, 0), Point(10, 10), Point(0, 10)], level=0)]
    plan = _make_plan(rooms, floors=floors)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.PARKING_MISSING in types


# ──────────────────────────────────────────────────────────
#  T11: Coverage exceeded
# ──────────────────────────────────────────────────────────
def test_coverage_exceeded(code, site):
    """Ground floor covering > 60% of site should fail."""
    # Site = 20x15 = 300m², max coverage = 180m²
    # Building = 16x14 = 224m² > 180m²
    rooms = [_make_room("Big", ZoneType.LIVING, 2, 0.5, 16, 14)]
    walls = [
        Wall(Point(2, 0.5), Point(18, 0.5)),
        Wall(Point(18, 0.5), Point(18, 14.5)),
        Wall(Point(18, 14.5), Point(2, 14.5)),
        Wall(Point(2, 14.5), Point(2, 0.5)),
    ]
    floors = [Floor([Point(2, 0.5), Point(18, 0.5), Point(18, 14.5), Point(2, 14.5)], level=0)]
    plan = _make_plan(rooms, walls=walls, floors=floors)
    report = code.check_compliance(plan, site)
    types = [v.type for v in report.violations]
    assert ViolationType.COVERAGE_EXCEEDED in types


# ──────────────────────────────────────────────────────────
#  T12: FAR exceeded
# ──────────────────────────────────────────────────────────
def test_far_exceeded(code, site):
    """FAR > 2.5 should trigger FAR_EXCEEDED for residential_mid."""
    # 3 floors x 270m² = 810m², site = 300m², FAR = 2.7 > 2.5
    rooms = [_make_room("L", ZoneType.LIVING, 0, 0, 18, 15)]
    boundary = [Point(0, 0), Point(18, 0), Point(18, 15), Point(0, 15)]
    floors = [
        Floor(list(boundary), level=0),
        Floor(list(boundary), level=1),
        Floor(list(boundary), level=2),
    ]
    plan = _make_plan(rooms, floors=floors)
    report = code.check_compliance(plan, site)
    types = [v.type for v in report.violations]
    assert ViolationType.FAR_EXCEEDED in types


# ──────────────────────────────────────────────────────────
#  T13: Bathroom no window
# ──────────────────────────────────────────────────────────
def test_bathroom_no_window(code):
    """Bathroom without window should trigger BATHROOM_NO_WINDOW."""
    rooms = [_make_room("Bath", ZoneType.BATHROOM, 5, 5, 2.5, 2.5, needs_window=True)]
    plan = _make_plan(rooms, windows=[])
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.BATHROOM_NO_WINDOW in types


# ──────────────────────────────────────────────────────────
#  T14: Kitchen no ventilation
# ──────────────────────────────────────────────────────────
def test_kitchen_no_vent(code):
    """Kitchen without window should trigger KITCHEN_NO_VENT."""
    rooms = [_make_room("Kit", ZoneType.KITCHEN, 5, 5, 4, 4, needs_window=True)]
    plan = _make_plan(rooms, windows=[])
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.KITCHEN_NO_VENT in types


# ──────────────────────────────────────────────────────────
#  T15: Severity levels
# ──────────────────────────────────────────────────────────
def test_severity_levels(code):
    """Room too small = CRITICAL, corridor narrow = WARNING."""
    rooms = [
        _make_room("Tiny", ZoneType.LIVING, 0, 0, 2, 2),
        _make_room("Hall", ZoneType.CORRIDOR, 5, 0, 5, 1.0),
    ]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    sev_map = {v.type: v.severity for v in report.violations}
    assert sev_map.get(ViolationType.ROOM_TOO_SMALL) == Severity.CRITICAL
    assert sev_map.get(ViolationType.CORRIDOR_TOO_NARROW) == Severity.WARNING


# ──────────────────────────────────────────────────────────
#  T16: Compliance report properties
# ──────────────────────────────────────────────────────────
def test_compliance_report_properties():
    """ComplianceReport score, is_compliant, counts."""
    report = ComplianceReport()
    report.total_checked = 10
    report.total_passed = 7
    report.violations = [
        Violation(ViolationType.ROOM_TOO_SMALL, Severity.CRITICAL, "R1", "bad", 5, 12),
        Violation(ViolationType.CORRIDOR_TOO_NARROW, Severity.WARNING, "C1", "narrow", 1.0, 1.2),
    ]
    assert report.score == 0.7
    assert not report.is_compliant  # has CRITICAL
    assert report.critical_count == 1
    assert report.warning_count == 1


# ──────────────────────────────────────────────────────────
#  T17: Empty plan
# ──────────────────────────────────────────────────────────
def test_empty_plan(code):
    """Empty plan should pass (nothing to check)."""
    plan = _make_plan([])
    report = code.check_compliance(plan)
    assert report.is_compliant
    assert len(report.violations) == 0


# ──────────────────────────────────────────────────────────
#  T18: Violation to_dict
# ──────────────────────────────────────────────────────────
def test_violation_to_dict():
    """Violation serializes to dict correctly."""
    v = Violation(ViolationType.FAR_EXCEEDED, Severity.WARNING, "FAR", "exceeded", 3.0, 2.5, "مبحث ۵")
    d = v.to_dict()
    assert d["type"] == "far_exceeded"
    assert d["severity"] == "warning"
    assert d["actual"] == 3.0
    assert d["required"] == 2.5
    assert "مبحث" in d["rule"]


# ──────────────────────────────────────────────────────────
#  T19: ComplianceReport to_dict
# ──────────────────────────────────────────────────────────
def test_compliance_report_to_dict():
    """ComplianceReport serializes to dict."""
    report = ComplianceReport()
    report.total_checked = 5
    report.total_passed = 4
    report.violations = [
        Violation(ViolationType.ROOM_TOO_SMALL, Severity.CRITICAL, "R1", "small", 5, 12),
    ]
    d = report.to_dict()
    assert d["compliant"] is False
    assert d["total_checked"] == 5
    assert len(d["violations"]) == 1


# ──────────────────────────────────────────────────────────
#  T20: suggest_fixes returns suggestions
# ──────────────────────────────────────────────────────────
def test_suggest_fixes():
    """suggest_fixes returns FixSuggestion for each violation."""
    rooms = [_make_room("Tiny", ZoneType.LIVING, 0, 0, 2, 2)]
    plan = _make_plan(rooms)
    code = IranBuildingCode()
    report = code.check_compliance(plan)
    fixes = suggest_fixes(report)
    assert len(fixes) > 0
    assert all(isinstance(f, FixSuggestion) for f in fixes)
    assert all(f.suggestion for f in fixes)


# ──────────────────────────────────────────────────────────
#  T21: FixSuggestion auto_fixable flag
# ──────────────────────────────────────────────────────────
def test_fix_auto_fixable():
    """Room too small and corridor narrow are auto-fixable; ceiling is not."""
    rooms = [
        _make_room("Tiny", ZoneType.LIVING, 0, 0, 2, 2),
        _make_room("Hall", ZoneType.CORRIDOR, 5, 0, 5, 1.0),
    ]
    levels = [Level("G", 0, 0), Level("F", 2400, 1)]
    plan = _make_plan(rooms, levels=levels)
    code = IranBuildingCode()
    report = code.check_compliance(plan)
    fixes = suggest_fixes(report)
    fixable = {f.violation.type: f.auto_fixable for f in fixes}
    assert fixable.get(ViolationType.ROOM_TOO_SMALL) is True
    assert fixable.get(ViolationType.CEILING_TOO_LOW) is False


# ──────────────────────────────────────────────────────────
#  T22: Custom zone type
# ──────────────────────────────────────────────────────────
def test_custom_zone_fallback(code):
    """ZoneType not in MIN_ROOM_AREA should use default 6.0m²."""
    rooms = [_make_room("Custom", ZoneType.SERVICE, 0, 0, 2, 2)]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    # SERVICE not in MIN_ROOM_AREA -> default 6.0, room is 4.0 -> violation
    types = [v.type for v in report.violations]
    assert ViolationType.ROOM_TOO_SMALL in types


# ──────────────────────────────────────────────────────────
#  T23: Needs window = False skips lighting check
# ──────────────────────────────────────────────────────────
def test_no_window_needed(code):
    """Room with needs_window=False should not trigger lighting check."""
    rooms = [_make_room("Storage", ZoneType.STORAGE, 0, 0, 3, 3, needs_window=False)]
    plan = _make_plan(rooms, windows=[])
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.LIGHTING_INSUFFICIENT not in types


# ──────────────────────────────────────────────────────────
#  T24: Multiple violations
# ──────────────────────────────────────────────────────────
def test_multiple_violations(code):
    """Plan with many issues should report all violations."""
    rooms = [
        _make_room("Tiny", ZoneType.LIVING, 0, 0, 2, 2),      # too small
        _make_room("Narrow", ZoneType.BEDROOM, 5, 0, 6, 2),   # too narrow
        _make_room("Dark", ZoneType.DINING, 0, 5, 4, 4),      # no window
    ]
    plan = _make_plan(rooms, windows=[])
    report = code.check_compliance(plan)
    assert len(report.violations) >= 3
    assert not report.is_compliant


# ──────────────────────────────────────────────────────────
#  T25: Parking with sufficient spaces
# ──────────────────────────────────────────────────────────
def test_parking_sufficient(code):
    """Building with parking room should not trigger PARKING_MISSING."""
    rooms = [
        _make_room("Living", ZoneType.LIVING, 0, 0, 5, 5),
        _make_room("Car", ZoneType.PARKING, 6, 0, 5, 5),
    ]
    plan = _make_plan(rooms)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.PARKING_MISSING not in types


# ──────────────────────────────────────────────────────────
#  T26: Multiple floors height check
# ──────────────────────────────────────────────────────────
def test_multiple_floors_height(code):
    """Multiple floors all with correct height should pass ceiling check."""
    levels = [
        Level("Basement", -3000, 0),
        Level("Ground", 0, 1),
        Level("First", 3000, 2),
    ]
    rooms = [_make_room("R", ZoneType.LIVING, 0, 0, 5, 5)]
    plan = _make_plan(rooms, levels=levels)
    report = code.check_compliance(plan)
    types = [v.type for v in report.violations]
    assert ViolationType.CEILING_TOO_LOW not in types
