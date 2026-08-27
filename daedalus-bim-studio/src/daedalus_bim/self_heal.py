"""DAEDALUS BIM Studio - Self-Healing Module"""
from __future__ import annotations
import logging
import time
from dataclasses import dataclass, field
from typing import Optional
from .models import SiteBoundary, RoomRequirement, Level, FloorPlan, Point
from .solver.engine import ConstraintSolver, SolverConfig

logger = logging.getLogger(__name__)


@dataclass
class HealAttempt:
    strategy: str
    rooms_removed: list
    success: bool
    plan: object = None
    error: str = None
    duration_ms: float = 0.0


@dataclass
class HealReport:
    original_error: str
    total_attempts: int
    successful_attempt: object
    all_attempts: list = field(default_factory=list)
    final_plan: object = None

    @property
    def healed(self):
        return self.successful_attempt is not None

    def to_dict(self):
        d = {"healed": self.healed, "total_attempts": self.total_attempts}
        if self.successful_attempt:
            d["strategy"] = self.successful_attempt.strategy
            d["rooms"] = len(self.final_plan.rooms) if self.final_plan else 0
        return d


STRATEGIES = ["relax_grid", "relax_setbacks", "remove_largest",
              "split_large", "no_adjacency", "minimal"]


class SelfHealer:
    def __init__(self, max_attempts=6):
        self.max_attempts = max_attempts

    def heal(self, site, setbacks, levels, rooms, adjacencies=None):
        report = HealReport(original_error="", total_attempts=0,
                           successful_attempt=None)
        t0 = time.time()
        try:
            solver = ConstraintSolver()
            solver.set_site(site, setbacks)
            solver.set_levels(levels)
            for r in rooms:
                solver.add_room(r)
            if adjacencies:
                for a, b, s in adjacencies:
                    solver.add_adjacency(a, b, s)
            plan = solver.solve_full()
            report.total_attempts = 1
            report.final_plan = plan
            att = HealAttempt(strategy="original", rooms_removed=[],
                            success=True, plan=plan,
                            duration_ms=(time.time()-t0)*1000)
            report.successful_attempt = att
            report.all_attempts.append(att)
            return report
        except Exception as e:
            report.original_error = str(e)

        cr = list(rooms)
        cs = dict(setbacks)
        ca = list(adjacencies) if adjacencies else []

        for sname in STRATEGIES[:self.max_attempts-1]:
            t0 = time.time()
            att = HealAttempt(strategy=sname, rooms_removed=[], success=False)
            try:
                sv = ConstraintSolver()
                if sname == "relax_grid":
                    sv.config = SolverConfig(grid_module=2.0)
                elif sname == "relax_setbacks":
                    cs = {k: v * 0.5 for k, v in cs.items()}
                elif sname == "remove_largest" and cr:
                    lx = max(cr, key=lambda r: r.target_area)
                    cr = [r for r in cr if r.name != lx.name]
                    att.rooms_removed = [lx.name]
                elif sname == "split_large":
                    nr = []
                    for r in cr:
                        if r.target_area > 20:
                            nr.append(RoomRequirement(
                                name=r.name, zone_type=r.zone_type,
                                min_area=r.min_area/2, target_area=r.target_area/2,
                                min_width=max(r.min_width/2, 1.5),
                                min_height=max(r.min_height/2, 1.5),
                                privacy=r.privacy,
                                preferred_orientation=r.preferred_orientation,
                                needs_window=r.needs_window,
                                adjacent_to=r.adjacent_to))
                        else:
                            nr.append(r)
                    cr = nr
                elif sname == "no_adjacency":
                    ca = []
                elif sname == "minimal":
                    sv.config = SolverConfig(grid_module=0.5, corridor_width=1.0,
                                            wall_thickness=0.15)
                    ca = []
                    cs = {k: v * 0.3 for k, v in setbacks.items()}

                sv.set_site(site, cs)
                sv.set_levels(levels)
                for r in cr:
                    sv.add_room(r)
                for a, b, s in ca:
                    sv.add_adjacency(a, b, s)
                plan = sv.solve_full()
                att.success = True
                att.plan = plan
                att.duration_ms = (time.time()-t0)*1000
                report.total_attempts += 1
                report.all_attempts.append(att)
                report.successful_attempt = att
                report.final_plan = plan
                return report
            except Exception as e:
                att.error = str(e)
                att.duration_ms = (time.time()-t0)*1000
                report.total_attempts += 1
                report.all_attempts.append(att)

        return report

    def log_report(self, report):
        lines = ["="*50, "SELF-HEAL REPORT", "="*50]
        lines.append(f"Error: {report.original_error}")
        lines.append(f"Attempts: {report.total_attempts}  Healed: {report.healed}")
        if report.successful_attempt:
            lines.append(f"Strategy: {report.successful_attempt.strategy}")
            rooms = len(report.final_plan.rooms) if report.final_plan else 0
            lines.append(f"Rooms in plan: {rooms}")
        for a in report.all_attempts:
            s = "OK" if a.success else "FAIL"
            lines.append(f"  [{s}] {a.strategy} ({a.duration_ms:.1f}ms)")
            if a.error:
                lines.append(f"    Error: {a.error[:100]}")
        lines.append("="*50)
        return chr(10).join(lines)
