"""DAEDALUS Vision Module - Eyes of the Architect."""
from __future__ import annotations
import os, time
from dataclasses import dataclass, field
from typing import Optional
from .bridge import RevitBridge

@dataclass
class VisionAnalysis:
    view_name: str
    view_type: str
    element_count: dict
    spatial_quality: float
    issues: list = field(default_factory=list)
    suggestions: list = field(default_factory=list)
    screenshot_path: Optional[str] = None

@dataclass
class VisualComparison:
    intended: str
    actual: str
    match_score: float
    discrepancies: list = field(default_factory=list)
    fixes: list = field(default_factory=list)

class VisionModule:
    def __init__(self, bridge: RevitBridge, output_dir: str = "daedalus_vision"):
        self.bridge = bridge
        self.output_dir = output_dir
        os.makedirs(output_dir, exist_ok=True)

    def capture_active_view(self, filename: str = None) -> dict:
        if not filename:
            filename = f"view_{int(time.time())}.png"
        path = os.path.join(self.output_dir, filename)
        result = self.bridge.send_command("export_image", {
            "output_path": path, "file_type": "PNG", "dpi": 150, "export_range": "CurrentView"
        })
        if result.get("success"):
            return {"success": True, "file_path": path, "view_name": result.get("view_name", "Unknown")}
        return {"success": False, "error": result.get("error", "Export failed")}

    def capture_all_views(self) -> list:
        captures = []
        vr = self.bridge.send_command("get_elements_by_category", {"category": "Views"})
        if not vr.get("success"):
            return [{"success": False, "error": "Cannot get views"}]
        for view in vr.get("elements", [])[:10]:
            vn = view.get("name", "Unknown")
            self.bridge.send_command("set_active_view", {"view_name": vn})
            time.sleep(1)
            cap = self.capture_active_view(f"{vn.replace(chr(32), chr(95))}.png")
            cap["view_type"] = view.get("type", "Unknown")
            captures.append(cap)
        return captures

    def analyze_view(self, view_name: str = None) -> VisionAnalysis:
        er = self.bridge.send_command("get_current_view_elements", {})
        if not er.get("success"):
            return VisionAnalysis(view_name=view_name or "Unknown", view_type="Unknown", element_count={}, spatial_quality=0.0, issues=["Cannot read elements"])
        elements = er.get("elements", [])
        cats = {}
        for e in elements:
            c = e.get("category", "Unknown")
            cats[c] = cats.get(c, 0) + 1
        issues, suggestions = [], []
        q = 0.7
        wc, dc, wnc = cats.get("Walls", 0), cats.get("Doors", 0), cats.get("Windows", 0)
        if wc > 0:
            wwr = wnc / wc
            if wwr < 0.1:
                issues.append("Low window-to-wall ratio")
                suggestions.append("Add more windows or light slots")
                q -= 0.1
        rc = cats.get("Rooms", 0)
        if rc > 0 and dc == 0:
            issues.append("No doors - rooms may be inaccessible")
            suggestions.append("Add doors")
            q -= 0.2
        if sum(cats.values()) < 5:
            issues.append("Very few elements")
            q -= 0.15
        cap = self.capture_active_view()
        return VisionAnalysis(view_name=view_name or cap.get("view_name", "Unknown"), view_type="Analysis", element_count=cats, spatial_quality=max(0.0, min(1.0, q)), issues=issues, suggestions=suggestions, screenshot_path=cap.get("file_path"))

    def analyze_spatial_composition(self) -> dict:
        rr = self.bridge.send_command("get_elements_by_category", {"category": "Rooms"})
        if not rr.get("success") or not rr.get("elements"):
            return {"quality": 0.0, "message": "No rooms found"}
        rooms = rr.get("elements", [])
        names = " ".join(r.get("name", "") for r in rooms).lower()
        issues, suggestions = [], []
        q = 0.7
        has_pub = any(k in names for k in ["living", "lobby", "entrance"])
        has_priv = any(k in names for k in ["bedroom", "master", "suite"])
        has_svc = any(k in names for k in ["kitchen", "bathroom", "utility"])
        if not has_pub:
            issues.append("No public spaces")
            suggestions.append("Add living room or entrance")
        if not has_priv:
            issues.append("No private spaces")
            suggestions.append("Add bedrooms")
        if has_pub and has_priv and has_svc:
            q += 0.15
        dr = self.bridge.send_command("get_elements_by_category", {"category": "Doors"})
        dc = len(dr.get("elements", [])) if dr.get("success") else 0
        if dc < len(rooms):
            issues.append(f"Only {dc} doors for {len(rooms)} rooms")
            q -= 0.1
        return {"room_count": len(rooms), "issues": issues, "suggestions": suggestions, "quality": max(0.0, min(1.0, q))}

    def compare_with_intent(self, intent: str) -> VisualComparison:
        analysis = self.analyze_spatial_composition()
        disc, fixes = [], []
        il = intent.lower()
        if "courtyard" in il and analysis.get("room_count", 0) < 3:
            disc.append("Intent: courtyard but few rooms")
            fixes.append("Add courtyard walls")
        if "pool" in il or "water" in il:
            rr = self.bridge.send_command("get_elements_by_category", {"category": "Rooms"})
            rooms = [r.get("name", "") for r in rr.get("elements", [])] if rr.get("success") else []
            if not any("water" in r.lower() for r in rooms):
                disc.append("Intent: water feature but none found")
                fixes.append("Add water feature")
        ms = analysis.get("quality", 0.5)
        if not disc:
            ms = min(1.0, ms + 0.2)
        return VisualComparison(intended=intent, actual=f"{analysis.get('room_count', 0)} rooms", match_score=ms, discrepancies=disc, fixes=fixes)

    def see_and_evaluate(self) -> dict:
        cap = self.capture_active_view()
        sp = self.analyze_spatial_composition()
        va = self.analyze_view()
        all_issues = sp.get("issues", []) + va.issues
        all_sug = sp.get("suggestions", []) + va.suggestions
        q = (sp.get("quality", 0) + va.spatial_quality) / 2
        return {"screenshot": cap.get("file_path"), "quality_score": q, "element_count": va.element_count, "issues": all_issues, "suggestions": all_sug, "room_count": sp.get("room_count", 0), "verdict": "GOOD" if q > 0.7 else "NEEDS_WORK" if q > 0.4 else "POOR"}
