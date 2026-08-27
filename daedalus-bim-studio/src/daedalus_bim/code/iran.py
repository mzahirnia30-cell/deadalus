"""DAEDALUS BIM Studio - Iran Building Code (مبحث ۴ مقررات ملی ساختمان).

Implements key constraints from Iran's national building regulations:
- Minimum room dimensions (Section 4.3)
- Ceiling height requirements (Section 4.1)
- Setbacks from neighboring properties (Section 5.3)
- Natural lighting/ventilation requirements (Section 4.2)
- Parking requirements (Section 11)
- Floor Area Ratio (FAR) limits (Section 5.2)
- Building coverage ratio limits (Section 5.1)

References:
- Mabahes 4: General design criteria for buildings
- Mabahes 5: Fire safety (not covered here)
- Mabahes 11: Parking requirements
- Mabahes 21: Mechanical systems (not covered here)
"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

from daedalus_bim.models import (
    FloorPlan, SiteBoundary, RoomPlacement, RoomRequirement,
    Rect, Point, ZoneType, PrivacyLevel,
)


class ViolationType(Enum):
    ROOM_TOO_SMALL = "room_too_small"
    ROOM_TOO_NARROW = "room_too_narrow"
    CEILING_TOO_LOW = "ceiling_too_low"
    SETBACK_INSUFFICIENT = "setback_insufficient"
    LIGHTING_INSUFFICIENT = "lighting_insufficient"
    PARKING_MISSING = "parking_missing"
    FAR_EXCEEDED = "far_exceeded"
    COVERAGE_EXCEEDED = "coverage_exceeded"
    BATHROOM_NO_WINDOW = "bathroom_no_window"
    KITCHEN_NO_VENT = "kitchen_no_vent"
    CORRIDOR_TOO_NARROW = "corridor_too_narrow"
    STAIR_WIDTH = "stair_width"


class Severity(Enum):
    CRITICAL = "critical"    # Must fix, illegal
    WARNING = "warning"      # Should fix, suboptimal
    INFO = "info"            # Recommendation


@dataclass
class Violation:
    """A single building code violation."""
    type: ViolationType
    severity: Severity
    room_name: str
    message: str
    actual: float
    required: float
    rule_reference: str = ""

    def to_dict(self) -> dict:
        return {
            "type": self.type.value,
            "severity": self.severity.value,
            "room": self.room_name,
            "message": self.message,
            "actual": round(self.actual, 2),
            "required": round(self.required, 2),
            "rule": self.rule_reference,
        }


@dataclass
class ComplianceReport:
    """Full compliance check result."""
    violations: list[Violation] = field(default_factory=list)
    total_checked: int = 0
    total_passed: int = 0
    total_violations: int = 0

    @property
    def is_compliant(self) -> bool:
        return not any(v.severity == Severity.CRITICAL for v in self.violations)

    @property
    def score(self) -> float:
        if self.total_checked == 0:
            return 1.0
        return self.total_passed / self.total_checked

    @property
    def critical_count(self) -> int:
        return sum(1 for v in self.violations if v.severity == Severity.CRITICAL)

    @property
    def warning_count(self) -> int:
        return sum(1 for v in self.violations if v.severity == Severity.WARNING)

    def to_dict(self) -> dict:
        return {
            "compliant": self.is_compliant,
            "score": round(self.score, 2),
            "total_checked": self.total_checked,
            "total_passed": self.total_passed,
            "violations": [v.to_dict() for v in self.violations],
            "critical": self.critical_count,
            "warnings": self.warning_count,
        }


@dataclass
class FixSuggestion:
    """A suggested fix for a violation."""
    violation: Violation
    suggestion: str
    new_value: Optional[float] = None
    auto_fixable: bool = False

    def to_dict(self) -> dict:
        return {
            "violation": self.violation.to_dict(),
            "suggestion": self.suggestion,
            "new_value": round(self.new_value, 2) if self.new_value else None,
            "auto_fixable": self.auto_fixable,
        }


# ======================================================================
#  Iran Building Code Constants (مبحث ۴)
# ======================================================================

# Minimum room areas (m²) — Section 4.3, Table 4.3.1
MIN_ROOM_AREA = {
    ZoneType.LIVING: 12.0,      # نشیمن
    ZoneType.DINING: 8.0,       # ناهارخوری
    ZoneType.KITCHEN: 8.0,      # آشپزخانه
    ZoneType.BEDROOM: 9.0,      # اتاق خواب
    ZoneType.BATHROOM: 4.0,     # حمام
    ZoneType.FOYER: 4.0,        # ورودی
    ZoneType.STUDY: 6.0,        # اتاق مطالعه
    ZoneType.STORAGE: 2.0,      # انباری
    ZoneType.RECREATION: 12.0,  # تفریحی
    ZoneType.CORRIDOR: 3.0,     # راهرو
    ZoneType.CLOSET: 1.5,       # کمد
}

# Minimum room widths (m) — Section 4.3
MIN_ROOM_WIDTH = {
    ZoneType.LIVING: 3.0,
    ZoneType.DINING: 2.5,
    ZoneType.KITCHEN: 2.5,
    ZoneType.BEDROOM: 3.0,
    ZoneType.BATHROOM: 1.5,
    ZoneType.FOYER: 2.0,
    ZoneType.STUDY: 2.5,
    ZoneType.STORAGE: 1.5,
    ZoneType.CORRIDOR: 1.5,
}

# Ceiling height (mm) — Section 4.1
MIN_CEILING_HEIGHT_RESIDENTIAL = 2600   # mm
MIN_CEILING_HEIGHT_COMMERCIAL = 3000    # mm
MIN_CEILING_HEIGHT_PARKING = 2200       # mm

# Setbacks (m) from property line — Section 5.3
# Based on street width and building height
DEFAULT_SETBACKS = {
    "north": 3.0,     # rear setback
    "south": 5.0,     # front setback (street side)
    "east": 1.5,      # side setback
    "west": 1.5,      # side setback
}

# For streets > 12m wide
FRONT_SETBACK_LARGE_STREET = 6.0
# For buildings > 12m height
FRONT_SETBACK_TALL_BUILDING = 8.0

# Natural lighting — Section 4.2
# Window area must be ≥ 1/10 of floor area for habitable rooms
MIN_WINDOW_TO_FLOOR_RATIO = 0.10
# Minimum window height from floor
MIN_WINDOW_SILL_HEIGHT = 0.60  # m
# Bathroom ventilation (must have window or shaft)
BATHROOM_REQUIRES_WINDOW = True
KITCHEN_REQUIRES_VENT = True

# Corridor width (m) — Section 4.3
MIN_CORRIDOR_WIDTH = 1.20  # m (residential)
MIN_CORRIDOR_WIDTH_PUBLIC = 1.50  # m (public/commercial)

# Stair width (m) — Section 4.3
MIN_STAIR_WIDTH = 0.90  # m (residential)
MIN_STAIR_WIDTH_PUBLIC = 1.20  # m

# Parking — Section 11
# m² of built area per parking space
PARKING_AREA_PER_CAR = {
    "residential": 100.0,   # 100m² per car
    "commercial": 80.0,     # 80m² per car
    "office": 60.0,         # 60m² per car
}
MIN_PARKING_WIDTH = 2.50  # m per car
MIN_PARKING_DEPTH = 5.00  # m per car
MIN_PARKING_AREA = MIN_PARKING_WIDTH * MIN_PARKING_DEPTH  # 12.5m²

# Floor Area Ratio (FAR) — Section 5.2
FAR_LIMITS = {
    "residential_low": 1.5,
    "residential_mid": 2.5,
    "residential_high": 3.5,
    "commercial": 4.0,
    "industrial": 2.0,
}

# Building coverage — Section 5.1
MAX_COVERAGE_RATIO = 0.60  # 60% of lot
MAX_COVERAGE_RATIO_LOW_DENSITY = 0.50  # 50% for low-density zones


class IranBuildingCode:
    """Iran Building Code checker (مبحث ۴ مقررات ملی ساختمان)."""

    def __init__(self, zone: str = "residential_mid"):
        """
        Args:
            zone: Zoning type for FAR/coverage limits
        """
        self.zone = zone
        self.setbacks = dict(DEFAULT_SETBACKS)
        self.ceiling_height = MIN_CEILING_HEIGHT_RESIDENTIAL
        self.far_limit = FAR_LIMITS.get(zone, 2.5)
        self.coverage_limit = MAX_COVERAGE_RATIO

    def check_compliance(
        self,
        plan: FloorPlan,
        site: Optional[SiteBoundary] = None,
    ) -> ComplianceReport:
        """Check a floor plan against Iran Building Code.

        Args:
            plan: Complete floor plan
            site: Site boundary (optional, for setbacks/coverage/FAR)

        Returns:
            ComplianceReport with all violations
        """
        report = ComplianceReport()

        # 1. Room dimensions
        for room in plan.rooms:
            self._check_room_size(room, report)
            self._check_room_width(room, report)
            self._check_lighting(room, plan, report)

        # 2. Ceiling height
        self._check_ceiling_height(plan, report)

        # 3. Corridor width
        self._check_corridors(plan, report)

        # 4. Site-level checks (if site provided)
        if site is not None:
            self._check_setbacks(plan, site, report)
            self._check_coverage(plan, site, report)
            self._check_far(plan, site, report)

        # 5. Parking
        self._check_parking(plan, report)

        # 6. Kitchen/Bathroom ventilation
        self._check_ventilation(plan, report)

        # Summary
        report.total_violations = len(report.violations)
        report.total_checked = report.total_violations + report.total_passed

        return report

    # ------------------------------------------------------------------ #
    #  Room dimension checks                                              #
    # ------------------------------------------------------------------ #

    def _check_room_size(self, room: RoomPlacement, report: ComplianceReport):
        """Check minimum room area."""
        min_area = MIN_ROOM_AREA.get(room.requirement.zone_type, 6.0)
        if room.area < min_area:
            report.violations.append(Violation(
                type=ViolationType.ROOM_TOO_SMALL,
                severity=Severity.CRITICAL,
                room_name=room.name,
                message=f"{room.name} area {room.area:.1f}m² < min {min_area:.1f}m²",
                actual=room.area,
                required=min_area,
                rule_reference="مبحث ۴, بند ۴.۳",
            ))
        else:
            report.total_passed += 1

    def _check_room_width(self, room: RoomPlacement, report: ComplianceReport):
        """Check minimum room width."""
        min_width = MIN_ROOM_WIDTH.get(room.requirement.zone_type, 2.0)
        actual_width = min(room.rect.width, room.rect.height)
        if actual_width < min_width:
            report.violations.append(Violation(
                type=ViolationType.ROOM_TOO_NARROW,
                severity=Severity.CRITICAL,
                room_name=room.name,
                message=f"{room.name} width {actual_width:.1f}m < min {min_width:.1f}m",
                actual=actual_width,
                required=min_width,
                rule_reference="مبحث ۴, بند ۴.۳",
            ))
        else:
            report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Lighting checks                                                    #
    # ------------------------------------------------------------------ #

    def _check_lighting(self, room: RoomPlacement, plan: FloorPlan, report: ComplianceReport):
        """Check natural lighting requirements."""
        if not room.requirement.needs_window:
            report.total_passed += 1
            return

        # Estimate window area from plan windows
        # Simplified: check if room has at least one window
        room_windows = [w for w in plan.windows
                        if self._point_in_room(w.position, room)]
        if not room_windows:
            # No window — check if room needs one
            if room.requirement.zone_type in (
                ZoneType.LIVING, ZoneType.BEDROOM, ZoneType.DINING,
                ZoneType.KITCHEN, ZoneType.STUDY,
            ):
                min_window_area = room.area * MIN_WINDOW_TO_FLOOR_RATIO
                report.violations.append(Violation(
                    type=ViolationType.LIGHTING_INSUFFICIENT,
                    severity=Severity.CRITICAL,
                    room_name=room.name,
                    message=f"{room.name}: no window for natural light (min {min_window_area:.1f}m² window needed)",
                    actual=0.0,
                    required=min_window_area,
                    rule_reference="مبحث ۴, بند ۴.۲",
                ))
            else:
                report.total_passed += 1
        else:
            # Has window — check area ratio
            total_window_area = sum(w.width * w.height for w in room_windows)
            min_window_area = room.area * MIN_WINDOW_TO_FLOOR_RATIO
            if total_window_area < min_window_area:
                report.violations.append(Violation(
                    type=ViolationType.LIGHTING_INSUFFICIENT,
                    severity=Severity.WARNING,
                    room_name=room.name,
                    message=f"{room.name}: window area {total_window_area:.1f}m² < {min_window_area:.1f}m² (1/10 of floor)",
                    actual=total_window_area,
                    required=min_window_area,
                    rule_reference="مبحث ۴, بند ۴.۲",
                ))
            else:
                report.total_passed += 1

    def _point_in_room(self, point: Point, room: RoomPlacement) -> bool:
        """Check if a point is inside a room (with tolerance)."""
        r = room.rect
        tol = 0.5  # 50cm tolerance for door/window placement
        return (r.x - tol <= point.x <= r.x2 + tol and
                r.y - tol <= point.y <= r.y2 + tol)

    # ------------------------------------------------------------------ #
    #  Ceiling height                                                     #
    # ------------------------------------------------------------------ #

    def _check_ceiling_height(self, plan: FloorPlan, report: ComplianceReport):
        """Check minimum ceiling height."""
        if len(plan.levels) < 2:
            return
        for i in range(len(plan.levels) - 1):
            h = plan.levels[i + 1].elevation - plan.levels[i].elevation
            if h < self.ceiling_height:
                report.violations.append(Violation(
                    type=ViolationType.CEILING_TOO_LOW,
                    severity=Severity.CRITICAL,
                    room_name=f"Level {plan.levels[i].name}",
                    message=f"Floor height {h}mm < min {self.ceiling_height}mm",
                    actual=h,
                    required=self.ceiling_height,
                    rule_reference="مبحث ۴, بند ۴.۱",
                ))
            else:
                report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Corridor checks                                                    #
    # ------------------------------------------------------------------ #

    def _check_corridors(self, plan: FloorPlan, report: ComplianceReport):
        """Check minimum corridor width."""
        corridors = [r for r in plan.rooms if r.requirement.zone_type == ZoneType.CORRIDOR]
        for corr in corridors:
            min_w = MIN_CORRIDOR_WIDTH
            actual = min(corr.rect.width, corr.rect.height)
            if actual < min_w:
                report.violations.append(Violation(
                    type=ViolationType.CORRIDOR_TOO_NARROW,
                    severity=Severity.WARNING,
                    room_name=corr.name,
                    message=f"Corridor width {actual:.1f}m < min {min_w:.1f}m",
                    actual=actual,
                    required=min_w,
                    rule_reference="مبحث ۴, بند ۴.۳",
                ))
            else:
                report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Setback checks                                                     #
    # ------------------------------------------------------------------ #

    def _check_setbacks(self, plan: FloorPlan, site: SiteBoundary, report: ComplianceReport):
        """Check setbacks from property boundaries."""
        # Get building bounding box
        if not plan.walls:
            report.total_passed += 1
            return
        xs = [w.start.x for w in plan.walls] + [w.end.x for w in plan.walls]
        ys = [w.start.y for w in plan.walls] + [w.end.y for w in plan.walls]
        build_min_x, build_max_x = min(xs), max(xs)
        build_min_y, build_max_y = min(ys), max(ys)

        # Site bounding box
        site_xs = [p.x for p in site.vertices]
        site_ys = [p.y for p in site.vertices]
        site_min_x, site_max_x = min(site_xs), max(site_xs)
        site_min_y, site_max_y = min(site_ys), max(site_ys)

        # Check each side
        setbacks_actual = {
            "south": build_min_y - site_min_y,  # front
            "north": site_max_y - build_max_y,  # rear
            "west": build_min_x - site_min_x,   # left
            "east": site_max_x - build_max_x,   # right
        }

        for side, required in self.setbacks.items():
            actual = setbacks_actual.get(side, 999)
            if actual < required:
                report.violations.append(Violation(
                    type=ViolationType.SETBACK_INSUFFICIENT,
                    severity=Severity.CRITICAL,
                    room_name=f"Setback {side}",
                    message=f"{side} setback {actual:.1f}m < required {required:.1f}m",
                    actual=actual,
                    required=required,
                    rule_reference="مبحث ۵, بند ۵.۳",
                ))
            else:
                report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Coverage ratio                                                     #
    # ------------------------------------------------------------------ #

    def _check_coverage(self, plan: FloorPlan, site: SiteBoundary, report: ComplianceReport):
        """Check building coverage ratio."""
        if not plan.floors:
            return
        # Ground floor coverage
        ground_floors = [f for f in plan.floors if f.level == 0]
        if not ground_floors:
            return
        coverage_area = sum(
            self._polygon_area(f.boundary) for f in ground_floors
        )
        site_area = site.area
        ratio = coverage_area / site_area if site_area > 0 else 0

        if ratio > self.coverage_limit:
            report.violations.append(Violation(
                type=ViolationType.COVERAGE_EXCEEDED,
                severity=Severity.CRITICAL,
                room_name="Building coverage",
                message=f"Coverage {ratio:.1%} > max {self.coverage_limit:.1%}",
                actual=ratio,
                required=self.coverage_limit,
                rule_reference="مبحث ۵, بند ۵.۱",
            ))
        else:
            report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  FAR                                                                #
    # ------------------------------------------------------------------ #

    def _check_far(self, plan: FloorPlan, site: SiteBoundary, report: ComplianceReport):
        """Check Floor Area Ratio."""
        if not plan.floors:
            return
        total_floor_area = sum(self._polygon_area(f.boundary) for f in plan.floors)
        site_area = site.area
        far = total_floor_area / site_area if site_area > 0 else 0

        if far > self.far_limit:
            report.violations.append(Violation(
                type=ViolationType.FAR_EXCEEDED,
                severity=Severity.WARNING,
                room_name="FAR",
                message=f"FAR {far:.2f} > limit {self.far_limit:.2f}",
                actual=far,
                required=self.far_limit,
                rule_reference="مبحث ۵, بند ۵.۲",
            ))
        else:
            report.total_passed += 1
        return

    # ------------------------------------------------------------------ #
    #  Parking                                                            #
    # ------------------------------------------------------------------ #

    def _check_parking(self, plan: FloorPlan, report: ComplianceReport):
        """Check minimum parking requirements."""
        total_area = sum(
            self._polygon_area(f.boundary) for f in plan.floors
        )
        if total_area <= 0:
            report.total_passed += 1
            return
        area_per_car = PARKING_AREA_PER_CAR.get("residential", 100.0)
        required_cars = max(1, int(total_area / area_per_car))
        existing_parking = sum(
            1 for r in plan.rooms
            if r.requirement.zone_type == ZoneType.PARKING
        )

        if existing_parking < required_cars:
            report.violations.append(Violation(
                type=ViolationType.PARKING_MISSING,
                severity=Severity.WARNING,
                room_name="Parking",
                message=f"Parking {existing_parking} spaces < required {required_cars} (for {total_area:.0f}m² built)",
                actual=float(existing_parking),
                required=float(required_cars),
                rule_reference="مبحث ۱۱",
            ))
        else:
            report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Ventilation                                                        #
    # ------------------------------------------------------------------ #

    def _check_ventilation(self, plan: FloorPlan, report: ComplianceReport):
        """Check kitchen/bathroom ventilation."""
        for room in plan.rooms:
            if room.requirement.zone_type == ZoneType.BATHROOM:
                has_window = any(
                    self._point_in_room(w.position, room) for w in plan.windows
                )
                if not has_window and BATHROOM_REQUIRES_WINDOW:
                    report.violations.append(Violation(
                        type=ViolationType.BATHROOM_NO_WINDOW,
                        severity=Severity.WARNING,
                        room_name=room.name,
                        message=f"{room.name}: requires window or ventilation shaft",
                        actual=0.0,
                        required=1.0,
                        rule_reference="مبحث ۴, بند ۴.۲",
                    ))
                else:
                    report.total_passed += 1

            elif room.requirement.zone_type == ZoneType.KITCHEN:
                has_vent = any(
                    self._point_in_room(w.position, room) for w in plan.windows
                )
                if not has_vent and KITCHEN_REQUIRES_VENT:
                    report.violations.append(Violation(
                        type=ViolationType.KITCHEN_NO_VENT,
                        severity=Severity.WARNING,
                        room_name=room.name,
                        message=f"{room.name}: requires ventilation (window or exhaust shaft)",
                        actual=0.0,
                        required=1.0,
                        rule_reference="مبحث ۴, بند ۴.۲",
                    ))
                else:
                    report.total_passed += 1

    # ------------------------------------------------------------------ #
    #  Geometry helpers                                                    #
    # ------------------------------------------------------------------ #

    @staticmethod
    def _polygon_area(points: list[Point]) -> float:
        """Shoelace formula for polygon area."""
        n = len(points)
        if n < 3:
            return 0.0
        a = 0.0
        for i in range(n):
            j = (i + 1) % n
            a += points[i].x * points[j].y
            a -= points[j].x * points[i].y
        return abs(a) / 2.0


# ======================================================================
#  Fix Suggestions
# ======================================================================

def suggest_fixes(report: ComplianceReport) -> list[FixSuggestion]:
    """Suggest fixes for all violations in a compliance report.

    Args:
        report: ComplianceReport from check_compliance()

    Returns:
        List of FixSuggestion with actionable recommendations
    """
    fixes = []
    for v in report.violations:
        fix = _suggest_single_fix(v)
        fixes.append(fix)
    return fixes


def _suggest_single_fix(v: Violation) -> FixSuggestion:
    """Generate a fix suggestion for a single violation."""

    if v.type == ViolationType.ROOM_TOO_SMALL:
        deficit = v.required - v.actual
        return FixSuggestion(
            violation=v,
            suggestion=f"Increase {v.room_name} area by {deficit:.1f}m². "
                       f"Options: extend walls, merge with adjacent space, or reduce setback.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.ROOM_TOO_NARROW:
        return FixSuggestion(
            violation=v,
            suggestion=f"Widen {v.room_name} to at least {v.required:.1f}m. "
                       f"Consider swapping room positions or adjusting partition walls.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.CEILING_TOO_LOW:
        deficit = v.required - v.actual
        return FixSuggestion(
            violation=v,
            suggestion=f"Increase floor-to-floor height by {deficit:.0f}mm. "
                       f"Consider raising the level elevation or reducing slab thickness.",
            new_value=v.required,
            auto_fixable=False,
        )

    if v.type == ViolationType.SETBACK_INSUFFICIENT:
        deficit = v.required - v.actual
        side = v.room_name.replace("Setback ", "")
        return FixSuggestion(
            violation=v,
            suggestion=f"Push building {deficit:.1f}m away from {side} property line. "
                       f"Reduce building footprint or shift position.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.LIGHTING_INSUFFICIENT:
        return FixSuggestion(
            violation=v,
            suggestion=f"Add window to {v.room_name}. Minimum window area: {v.required:.1f}m² "
                       f"(1/10 of floor area). Consider north-facing for diffused light.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.PARKING_MISSING:
        deficit = int(v.required - v.actual)
        return FixSuggestion(
            violation=v,
            suggestion=f"Add {deficit} parking space(s). Options: basement parking, "
                       f"mechanical parking, or reduce built area.",
            new_value=v.required,
            auto_fixable=False,
        )

    if v.type == ViolationType.COVERAGE_EXCEEDED:
        return FixSuggestion(
            violation=v,
            suggestion=f"Reduce ground floor footprint. Current: {v.actual:.1%}, "
                       f"max: {v.required:.1%}. Consider setbacks or courtyard.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.FAR_EXCEEDED:
        return FixSuggestion(
            violation=v,
            suggestion=f"Reduce total built area or increase site area. "
                       f"Current FAR: {v.actual:.2f}, limit: {v.required:.2f}.",
            new_value=v.required,
            auto_fixable=False,
        )

    if v.type == ViolationType.BATHROOM_NO_WINDOW:
        return FixSuggestion(
            violation=v,
            suggestion=f"Add ventilation shaft or window to {v.room_name}. "
                       f"Shaft min: 300×300mm. Or place bathroom on exterior wall.",
            new_value=1.0,
            auto_fixable=True,
        )

    if v.type == ViolationType.KITCHEN_NO_VENT:
        return FixSuggestion(
            violation=v,
            suggestion=f"Add exhaust ventilation to {v.room_name}. "
                       f"Options: window (min 1/10 floor area) or mechanical exhaust shaft.",
            new_value=1.0,
            auto_fixable=True,
        )

    if v.type == ViolationType.CORRIDOR_TOO_NARROW:
        return FixSuggestion(
            violation=v,
            suggestion=f"Widen corridor to {v.required:.1f}m minimum. "
                       f"Adjust adjacent room boundaries.",
            new_value=v.required,
            auto_fixable=True,
        )

    if v.type == ViolationType.STAIR_WIDTH:
        return FixSuggestion(
            violation=v,
            suggestion=f"Widen staircase to {v.required:.1f}m minimum.",
            new_value=v.required,
            auto_fixable=False,
        )

    # Default
    return FixSuggestion(
        violation=v,
        suggestion=f"Review {v.type.value}: {v.message}",
        new_value=None,
        auto_fixable=False,
    )
