"""DAEDALUS Human-Centric Design Module."""
from __future__ import annotations
from dataclasses import dataclass, field

@dataclass
class HumanCheck:
    name: str
    passed: bool
    severity: str
    message: str
    fix: str = ""

@dataclass
class LivabilityReport:
    score: float
    checks: list = field(default_factory=list)
    grade: str = ""
    summary: str = ""

class HumanCentricDesign:
    def check_accessibility(self, rooms, doors, corridors):
        checks = []
        for d in doors:
            w = d.get("width", 1.0)
            if w < 0.9:
                checks.append(HumanCheck("door_width", False, "critical", f"Door {w}m < 0.9m ADA min", "Widen to 0.9m"))
            else:
                checks.append(HumanCheck("door_width", True, "info", f"Door {w}m OK"))
        for c in corridors:
            w = c.get("width", 1.0)
            if w < 1.2:
                checks.append(HumanCheck("corridor", False, "critical", f"Corridor {w}m < 1.2m", "Widen to 1.2m"))
        if rooms and not doors:
            checks.append(HumanCheck("access", False, "critical", "No doors", "Add doors"))
        return checks

    def check_ergonomics(self, rooms):
        checks = []
        mins = {"bedroom": 12, "living": 15, "kitchen": 8, "bathroom": 4}
        for r in rooms:
            name = r.get("name", "").lower()
            area = r.get("area", 0)
            for k, m in mins.items():
                if k in name and 0 < area < m:
                    checks.append(HumanCheck("area", False, "warning", f"{r.get('name')} {area}m2 < {m}m2", f"Increase to {m}m2"))
                    break
        return checks

    def check_livability(self, rooms, windows):
        checks = []
        hab = [r for r in rooms if not any(k in r.get("name","").lower() for k in ["bathroom","utility","storage"])]
        if hab and not windows:
            checks.append(HumanCheck("light", False, "critical", "No windows", "Add windows"))
        elif hab and len(windows) < len(hab) * 0.5:
            checks.append(HumanCheck("light", False, "warning", f"{len(windows)} windows for {len(hab)} rooms", "Add more windows"))
        return checks

    def check_cultural(self, rooms, site=None):
        checks = []
        has_hashti = any(k in r.get("name","").lower() for r in rooms for k in ["entrance","hall","lobby"])
        if not has_hashti:
            checks.append(HumanCheck("hashti", False, "info", "No threshold space", "Add Hashti/entrance hall"))
        has_court = any("courtyard" in r.get("name","").lower() for r in rooms)
        if not has_court and site and site.get("area",0) > 200:
            checks.append(HumanCheck("courtyard", False, "info", "No courtyard", "Add courtyard"))
        return checks

    def evaluate(self, rooms, doors, windows, corridors=None, site=None):
        all_c = []
        all_c.extend(self.check_accessibility(rooms, doors, corridors or []))
        all_c.extend(self.check_ergonomics(rooms))
        all_c.extend(self.check_livability(rooms, windows))
        all_c.extend(self.check_cultural(rooms, site))
        total = len(all_c)
        passed = sum(1 for c in all_c if c.passed)
        crit = sum(1 for c in all_c if c.severity == "critical" and not c.passed)
        warn = sum(1 for c in all_c if c.severity == "warning" and not c.passed)
        score = (passed / total * 100) if total else 0
        score -= crit * 10 + warn * 3
        score = max(0, min(100, score))
        grade = "A" if score >= 80 else "B" if score >= 65 else "C" if score >= 50 else "D" if score >= 35 else "F"
        return LivabilityReport(score=score, checks=all_c, grade=grade, summary=f"{passed}/{total} passed, {crit} critical, {warn} warnings")
