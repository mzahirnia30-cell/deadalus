"""DAEDALUS Concept Facade — facade driven by architectural concept, not just style."""
from __future__ import annotations
from daedalus_bim.models import (
    ClientBrief, SiteContext, DesignConcept, FacadeDesign, FacadePanel,
)

FACADE_RULES = {
    "north": {"openness": 0.2, "brise": "none", "reason": "Privacy from neighbors, minimal sun"},
    "south": {"openness": 0.7, "brise": "horizontal", "reason": "Maximize winter sun, block summer sun"},
    "east": {"openness": 0.5, "brise": "vertical", "reason": "Morning sun, gentle light"},
    "west": {"openness": 0.3, "brise": "angled", "reason": "Block harsh afternoon sun"},
}

MATERIAL_PALETTES = {
    "brick": {"cladding": "exposed brick", "structure": "concrete", "accent": "wood"},
    "stone": {"cladding": "local stone", "structure": "concrete", "accent": "steel"},
    "concrete": {"cladding": "board-formed concrete", "structure": "concrete", "accent": "glass"},
    "wood": {"cladding": "timber cladding", "structure": "steel", "accent": "glass"},
    "glass": {"clading": "curtain wall", "structure": "steel", "accent": "aluminum"},
}

class ConceptFacadeGenerator:
    """Generates facades based on concept moves, not style labels."""

    def generate(self, brief: ClientBrief, concept: DesignConcept,
                 site: SiteContext, building_width: float = 15.0,
                 building_height: float = 7.0) -> dict[str, FacadeDesign]:
        """Generate all 4 facades based on concept + site."""
        facades = {}
        for orient in ["north", "south", "east", "west"]:
            rule = FACADE_RULES[orient]
            facade = self._design_facade(orient, rule, brief, concept, site,
                                         building_width, building_height)
            facades[orient] = facade
        return facades

    def _design_facade(self, orient, rule, brief, concept, site, w, h):
        openness = rule["openness"]
        # Adjust openness based on privacy needs
        if brief.privacy_level == "high" and orient in ("north", "west"):
            openness *= 0.5
        # Adjust based on views
        if orient in site.good_views:
            openness = min(0.8, openness + 0.2)
        if orient in site.noise_level and site.noise_level[orient] > 60:
            openness *= 0.6

        # Generate panels
        panels = []
        panel_width = 1.5  # meters
        num_panels = int(w / panel_width)
        for i in range(num_panels):
            x = i * panel_width
            # Vary opacity based on concept moves
            if "frame" in [m.move_type for m in concept.moves]:
                # Frame view: alternate solid/void
                opacity = 0.1 if i % 3 == 1 else 0.9
            elif "slice" in [m.move_type for m in concept.moves]:
                # Slice: thin horizontal strips
                opacity = 0.3 if i % 2 == 0 else 0.8
            elif "breathe" in [m.move_type for m in concept.moves]:
                # Breathe: perforated screen
                opacity = 0.4
            else:
                opacity = 1.0 - openness
            panels.append(FacadePanel(
                x=x, y=0, width=panel_width, height=h,
                material="glass" if opacity < 0.5 else "solid",
                opacity=opacity,
                angle=self._brise_angle(orient, rule["brise"]),
            ))

        # Material palette
        primary = concept.materials[0] if concept.materials else "concrete"
        palette = MATERIAL_PALETTES.get(primary, MATERIAL_PALETTES["concrete"])

        return FacadeDesign(
            orientation=orient,
            panels=panels,
            brise_soleil=rule["brise"],
            material_palette=[palette["cladding"], palette["structure"], palette["accent"]],
            openness=openness,
        )

    def _brise_angle(self, orient, brise_type):
        if brise_type == "horizontal": return 0
        if brise_type == "vertical": return 90
        if brise_type == "angled": return 45
        return 0
