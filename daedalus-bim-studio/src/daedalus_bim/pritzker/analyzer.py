"""Pritzker Analyzer"""
from __future__ import annotations
from dataclasses import dataclass, field
from ..models import SiteBoundary, RoomRequirement, Point
from .principles import PritzkerPrinciple, DesignDNA, PrincipleScore, DEFAULT_WEIGHTS, get_architect_profile

@dataclass
class SiteAnalysis:
    site: object
    area: float = 0.0
    aspect_ratio: float = 0.0
    orientation: str = "unknown"
    climate_zone: str = "temperate"

@dataclass
class ProgramAnalysis:
    total_area: float = 0.0
    room_count: int = 0
    privacy_distribution: dict = field(default_factory=dict)

class PritzkerAnalyzer:
    def analyze_site(self, site, climate="temperate"):
        sa = SiteAnalysis(site=site, area=site.area, climate_zone=climate)
        xs=[p.x for p in site.vertices]; ys=[p.y for p in site.vertices]
        w=max(xs)-min(xs); h=max(ys)-min(ys)
        sa.aspect_ratio = max(w,h)/max(min(w,h),0.1)
        sa.orientation = "south" if h>w else "east"
        return sa

    def analyze_program(self, rooms):
        pa = ProgramAnalysis(total_area=sum(r.target_area for r in rooms), room_count=len(rooms))
        for r in rooms:
            pa.privacy_distribution[r.privacy.value] = pa.privacy_distribution.get(r.privacy.value,0)+1
        return pa

    def generate_design_dna(self, site_analysis, program_analysis, architect=""):
        profile = get_architect_profile(architect) if architect else {}
        scores = []
        for p in PritzkerPrinciple:
            base = profile.get(p, 0.5)
            if p == PritzkerPrinciple.SITE_SENSITIVITY and site_analysis.area > 200: base = min(1.0, base+0.2)
            elif p == PritzkerPrinciple.COMMUNITY_FOCUS and program_analysis.room_count > 5: base = min(1.0, base+0.1)
            scores.append(PrincipleScore(principle=p, weight=DEFAULT_WEIGHTS[p], score=min(1.0,base)))
        return DesignDNA(name="auto-"+(architect or "default"), scores=scores, architect_influence=architect)