"""MIMO 2.5 Plugin - AI-powered architecture generation"""
from __future__ import annotations
from dataclasses import dataclass, field
from .pritzker.principles import DesignDNA, PritzkerPrinciple, create_default_dna, get_architect_profile, merge_profiles
from .pritzker.analyzer import PritzkerAnalyzer, SiteAnalysis, ProgramAnalysis
from .pritzker.generator import PritzkerGenerator
from .pritzker.evaluator import PritzkerEvaluator
from .models import SiteBoundary, RoomRequirement, Point

@dataclass
class MIMOResponse:
    prompt: str = ""
    design_dna: object = None
    massing: object = None
    materials: list = field(default_factory=list)
    evaluation: object = None

class MIMOPlugin:
    def __init__(self):
        self.analyzer = PritzkerAnalyzer()
        self.generator = PritzkerGenerator()
        self.evaluator = PritzkerEvaluator()

    def build_prompt(self, site, rooms, architect_style="", climate="temperate"):
        sa = self.analyzer.analyze_site(site, climate)
        pa = self.analyzer.analyze_program(rooms)
        dna = self.analyzer.generate_design_dna(sa, pa, architect_style)
        prompt_lines = ["Design a building with these characteristics:"]
        prompt_lines.append("Site: %.0f m2, aspect ratio %.1f" % (sa.area, sa.aspect_ratio))
        prompt_lines.append("Program: %d rooms, %.0f m2 total" % (pa.room_count, pa.total_area))
        prompt_lines.append("Climate: %s" % climate)
        prompt_lines.append("Key principles:")
        for s in dna.top_principles(5):
            prompt_lines.append("  - %s: %.1f" % (s.principle.value, s.weighted_score))
        if architect_style:
            prompt_lines.append("Influence: %s" % architect_style)
        return chr(10).join(prompt_lines), dna

    def generate_design(self, site, rooms, architect_style="", climate="temperate"):
        sa = self.analyzer.analyze_site(site, climate)
        pa = self.analyzer.analyze_program(rooms)
        dna = self.analyzer.generate_design_dna(sa, pa, architect_style)
        massing = self.generator.generate_massing(dna, site)
        materials = self.generator.suggest_materials(dna, climate)
        evaluation = self.evaluator.evaluate(dna)
        prompt, _ = self.build_prompt(site, rooms, architect_style, climate)
        return MIMOResponse(prompt=prompt, design_dna=dna, massing=massing, materials=materials, evaluation=evaluation)

    def compare_styles(self, site, rooms, style1, style2):
        r1 = self.generate_design(site, rooms, style1)
        r2 = self.generate_design(site, rooms, style2)
        return {"style1": {"name": style1, "score": r1.evaluation.total_score, "rating": r1.evaluation.rating},
                "style2": {"name": style2, "score": r2.evaluation.total_score, "rating": r2.evaluation.rating}}