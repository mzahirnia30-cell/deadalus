"""Pritzker Evaluator"""
from __future__ import annotations
from dataclasses import dataclass, field
from .principles import DesignDNA, PritzkerPrinciple, get_architect_profile

@dataclass
class EvaluationResult:
    dna_name: str = ""
    total_score: float = 0.0
    principle_scores: dict = field(default_factory=dict)
    improvements: list = field(default_factory=list)
    rating: str = ""

class PritzkerEvaluator:
    def evaluate(self, dna):
        er = EvaluationResult(dna_name=dna.name, total_score=dna.total_score)
        for s in dna.scores:
            er.principle_scores[s.principle.value] = round(s.weighted_score, 2)
        if dna.average_score >= 0.8: er.rating = "Excellent"
        elif dna.average_score >= 0.6: er.rating = "Good"
        elif dna.average_score >= 0.4: er.rating = "Adequate"
        else: er.rating = "Needs improvement"
        for s in dna.weak_principles(3):
            if s.weighted_score < 0.5:
                er.improvements.append("Strengthen %s (currently %.1f)" % (s.principle.value, s.weighted_score))
        return er

    def compare_with_architect(self, dna, architect_name):
        profile = get_architect_profile(architect_name)
        if not profile: return {"error": "Unknown architect"}
        sim = 0.0
        for s in dna.scores:
            target = profile.get(s.principle, 0.5)
            sim += 1.0 - abs(s.score - target)
        return {"architect": architect_name, "similarity": round(sim/max(len(dna.scores),1), 2)}