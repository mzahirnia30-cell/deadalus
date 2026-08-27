"""Pritzker Principles - 12 universal design principles"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum

class PritzkerPrinciple(Enum):
    SITE_SENSITIVITY = "site_sensitivity"
    LIGHT_MASTERY = "light_mastery"
    MATERIAL_HONESTY = "material_honesty"
    HUMAN_SCALE = "human_scale"
    COURTYARD_VOID = "courtyard_void"
    STRUCTURAL_POETRY = "structural_poetry"
    COMMUNITY_FOCUS = "community_focus"
    CULTURAL_IDENTITY = "cultural_identity"
    PROCESS_DRIVEN = "process_driven"
    SIMPLICITY_COMPLEXITY = "simplicity_complexity"
    SUSTAINABILITY = "sustainability"
    VITRUVIAN_BALANCE = "vitruvian_balance"

DEFAULT_WEIGHTS = {
    PritzkerPrinciple.SITE_SENSITIVITY: 1.0,
    PritzkerPrinciple.LIGHT_MASTERY: 0.9,
    PritzkerPrinciple.MATERIAL_HONESTY: 0.8,
    PritzkerPrinciple.HUMAN_SCALE: 0.9,
    PritzkerPrinciple.COURTYARD_VOID: 0.7,
    PritzkerPrinciple.STRUCTURAL_POETRY: 0.8,
    PritzkerPrinciple.COMMUNITY_FOCUS: 0.7,
    PritzkerPrinciple.CULTURAL_IDENTITY: 0.8,
    PritzkerPrinciple.PROCESS_DRIVEN: 0.6,
    PritzkerPrinciple.SIMPLICITY_COMPLEXITY: 0.8,
    PritzkerPrinciple.SUSTAINABILITY: 0.9,
    PritzkerPrinciple.VITRUVIAN_BALANCE: 1.0,
}

@dataclass
class PrincipleScore:
    principle: PritzkerPrinciple
    weight: float = 1.0
    score: float = 0.0
    reasoning: str = ""
    @property
    def weighted_score(self): return self.weight * self.score

@dataclass
class DesignDNA:
    name: str = "untitled"
    scores: list = field(default_factory=list)
    architect_influence: str = ""
    @property
    def total_score(self): return sum(s.weighted_score for s in self.scores)
    @property
    def average_score(self): return self.total_score / max(len(self.scores), 1)
    def top_principles(self, n=3): return sorted(self.scores, key=lambda s: -s.weighted_score)[:n]
    def weak_principles(self, n=3): return sorted(self.scores, key=lambda s: s.weighted_score)[:n]
    def to_dict(self): return {"name":self.name,"total_score":round(self.total_score,2),"average_score":round(self.average_score,2),"principles":{s.principle.value:round(s.weighted_score,2) for s in self.scores}}
    def describe(self):
        lines = [f"DesignDNA: {self.name}", f"Total: {self.total_score:.1f} | Avg: {self.average_score:.1f}"]
        for s in self.top_principles(3): lines.append(f"  {s.principle.value}: {s.weighted_score:.1f}")
        return chr(10).join(lines)

def get_architect_profile(name):
    profiles = {
        "ando":{PritzkerPrinciple.LIGHT_MASTERY:1.0,PritzkerPrinciple.MATERIAL_HONESTY:1.0,PritzkerPrinciple.SIMPLICITY_COMPLEXITY:1.0},
        "zumthor":{PritzkerPrinciple.MATERIAL_HONESTY:1.0,PritzkerPrinciple.LIGHT_MASTERY:1.0,PritzkerPrinciple.HUMAN_SCALE:1.0},
        "gehry":{PritzkerPrinciple.STRUCTURAL_POETRY:1.0,PritzkerPrinciple.SIMPLICITY_COMPLEXITY:1.0,PritzkerPrinciple.PROCESS_DRIVEN:1.0},
        "kere":{PritzkerPrinciple.COMMUNITY_FOCUS:1.0,PritzkerPrinciple.SUSTAINABILITY:1.0,PritzkerPrinciple.CULTURAL_IDENTITY:1.0},
        "aravena":{PritzkerPrinciple.COMMUNITY_FOCUS:1.0,PritzkerPrinciple.SUSTAINABILITY:1.0,PritzkerPrinciple.SITE_SENSITIVITY:0.9},
        "barragan":{PritzkerPrinciple.CULTURAL_IDENTITY:1.0,PritzkerPrinciple.LIGHT_MASTERY:1.0,PritzkerPrinciple.COURTYARD_VOID:1.0},
        "siza":{PritzkerPrinciple.SITE_SENSITIVITY:1.0,PritzkerPrinciple.HUMAN_SCALE:1.0,PritzkerPrinciple.SIMPLICITY_COMPLEXITY:1.0},
        "hadid":{PritzkerPrinciple.STRUCTURAL_POETRY:1.0,PritzkerPrinciple.SIMPLICITY_COMPLEXITY:1.0,PritzkerPrinciple.PROCESS_DRIVEN:1.0},
        "foster":{PritzkerPrinciple.STRUCTURAL_POETRY:1.0,PritzkerPrinciple.SUSTAINABILITY:1.0},
        "piano":{PritzkerPrinciple.STRUCTURAL_POETRY:1.0,PritzkerPrinciple.PROCESS_DRIVEN:1.0},
    }
    return profiles.get(name.lower().split("_")[-1], {})

def create_default_dna(name="default"):
    return DesignDNA(name=name, scores=[PrincipleScore(principle=p, weight=DEFAULT_WEIGHTS[p], score=0.5) for p in PritzkerPrinciple])

def merge_profiles(p1, p2, w1=0.6, w2=0.4):
    return {k: w1*p1.get(k,0)+w2*p2.get(k,0) for k in set(list(p1.keys())+list(p2.keys()))}
