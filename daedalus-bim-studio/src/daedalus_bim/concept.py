"""DAEDALUS Concept Generator — from brief to architectural concept."""
from __future__ import annotations
from daedalus_bim.models import (
    ClientBrief, SiteContext, DesignConcept, SpatialMove,
    SpatialSequence, MaterialSpec,
)

CONCEPT_TEMPLATES = {
    "courtyard_poem": {
        "name": "House of Courtyards",
        "narrative": "A home that unfolds like a poem, each courtyard a stanza of light and shadow.",
        "moves": ["carve", "frame", "flow"],
        "materials": ["brick", "wood", "water"],
        "climate": ["hot_dry"],
        "culture": ["iranian", "japanese"],
    },
    "slope_terrace": {
        "name": "Terraced Landscape",
        "narrative": "The building grows from the earth, each level a new horizon.",
        "moves": ["fold", "stack", "breathe"],
        "materials": ["stone", "concrete", "glass"],
        "climate": ["temperate", "cold"],
        "culture": ["modern", "swiss"],
    },
    "light_frame": {
        "name": "House of Light",
        "narrative": "Every room is a frame for the sun, every wall a canvas for shadow.",
        "moves": ["slice", "frame", "nest"],
        "materials": ["concrete", "glass", "light"],
        "climate": ["temperate", "cold"],
        "culture": ["modern", "japanese"],
    },
    "wind_flow": {
        "name": "Breathing House",
        "narrative": "The house breathes with the wind, each opening a lung of the building.",
        "moves": ["breathe", "flow", "slice"],
        "materials": ["wood", "bamboo", "thatch"],
        "climate": ["hot_humid"],
        "culture": ["tropical", "southeast_asian"],
    },
    "solid_shell": {
        "name": "Stone Shell",
        "narrative": "A protective shell carved by time, sheltering life within.",
        "moves": ["carve", "nest", "twist"],
        "materials": ["stone", "rammed_earth", "wood"],
        "climate": ["hot_dry", "cold"],
        "culture": ["iranian", "north_african"],
    },
}

class ConceptGenerator:
    def __init__(self):
        self.templates = CONCEPT_TEMPLATES

    def generate(self, brief: ClientBrief, site: SiteContext = None) -> list[DesignConcept]:
        """Generate 3 concept options from a client brief."""
        concepts = []
        # Score each template against the brief
        scored = []
        for key, tmpl in self.templates.items():
            score = self._score(tmpl, brief, site)
            scored.append((score, key, tmpl))
        scored.sort(key=lambda x: -x[0])
        # Return top 3
        for score, key, tmpl in scored[:3]:
            concept = self._build_concept(tmpl, brief, site)
            concepts.append(concept)
        return concepts

    def _score(self, tmpl, brief, site):
        score = 0
        # Climate match
        if site and hasattr(site, "best_sun_orientation"):
            pass  # future: score based on site
        if brief.climate in tmpl.get("climate", []): score += 3
        if brief.cultural_context in tmpl.get("culture", []): score += 2
        # Lifestyle match
        if brief.indoor_outdoor == "extensive" and "flow" in tmpl.get("moves", []): score += 2
        if brief.privacy_level == "high" and "nest" in tmpl.get("moves", []): score += 1
        if brief.spatial_feel == "open" and "flow" in tmpl.get("moves", []): score += 1
        if brief.spatial_feel == "enclosed" and "carve" in tmpl.get("moves", []): score += 1
        return score

    def _build_concept(self, tmpl, brief, site):
        moves = [SpatialMove(m, f"{m} operation", "mass") for m in tmpl["moves"]]
        return DesignConcept(
            name=tmpl["name"],
            narrative=tmpl["narrative"],
            moves=moves,
            materials=tmpl["materials"],
            relationship_to_land=self._land_relationship(brief, site),
            spatial_feel=brief.spatial_feel,
            climate_strategy=brief.climate,
            cultural_reference=brief.cultural_context,
        )

    def _land_relationship(self, brief, site):
        if not site: return "Sits on flat land"
        if hasattr(site, "slope") and site.slope > 5: return "Follows the slope, terraced"
        return "Embraces the ground, courtyard-centered"

