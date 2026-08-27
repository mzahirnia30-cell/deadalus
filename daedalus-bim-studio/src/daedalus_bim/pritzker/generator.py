"""Pritzker Generator - Massing from DesignDNA"""
from __future__ import annotations
from dataclasses import dataclass, field
from ..models import SiteBoundary, Point, Rect
from ..big.diagrams import BIGDiagramEngine
from .principles import DesignDNA, PritzkerPrinciple

@dataclass
class MassingResult:
    volumes: list = field(default_factory=list)
    courtyards: list = field(default_factory=list)
    strategy: str = ""

class PritzkerGenerator:
    def __init__(self): self.diagram_engine = BIGDiagramEngine()

    def generate_massing(self, dna, site, height=7.2):
        strategy = self._select_strategy(dna)
        diagram = self.diagram_engine.generate_diagram(dna.name, site, strategy=strategy, height=height)
        r = diagram.result
        return MassingResult(volumes=r.volumes if r else [], courtyards=r.courtyards if r else [], strategy=strategy)

    def _select_strategy(self, dna):
        top = dna.top_principles(3)
        names = [s.principle.value for s in top]
        if "courtyard_void" in names: return "carve"
        if "structural_poetry" in names: return "stack"
        if "simplicity_complexity" in names: return "split"
        return "carve"

    def suggest_materials(self, dna, climate="temperate"):
        mats = ["exposed concrete", "natural stone", "raw wood"]
        if climate=="hot": mats.extend(["rammed earth", "white plaster"])
        elif climate=="cold": mats.extend(["timber cladding", "green roof"])
        else: mats.extend(["glass curtain wall", "steel frame"])
        return mats