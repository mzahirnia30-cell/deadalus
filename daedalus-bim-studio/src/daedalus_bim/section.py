"""DAEDALUS Section Designer — vertical design of the building."""
from __future__ import annotations
from daedalus_bim.models import ClientBrief, DesignConcept, SectionCut

class SectionDesigner:
    """Designs the vertical experience of the building.
    
    Plan tells you WHERE things are.
    Section tells you HOW THEY FEEL.
    A 3m ceiling feels different from a 5m ceiling.
    A skylight changes everything.
    """

    def design(self, brief: ClientBrief, concept: DesignConcept, site_width: float = 15.0) -> list[SectionCut]:
        """Generate sections based on concept and brief."""
        sections = []

        # Main NS section — through the heart of the building
        ns = SectionCut(
            name="Main Section (North-South)",
            direction="NS",
            position=site_width / 2,
            heights=[
                {"x": 0, "ceiling": 3.0, "label": "Entry"},
                {"x": 3, "ceiling": 3.0, "label": "Hashti" if brief.cultural_context == "iranian" else "Corridor"},
                {"x": 6, "ceiling": 4.5 if "carve" in [m.move_type for m in concept.moves] else 3.0, "label": "Living"},
                {"x": 9, "ceiling": 0, "label": "Courtyard" if "carve" in [m.move_type for m in concept.moves] else "Garden"},
                {"x": 12, "ceiling": 3.0, "label": "Kitchen"},
            ],
            double_height=[{"x": 6, "width": 3}] if brief.spatial_feel == "open" else [],
            skylights=[{"x": 6, "width": 1.5}] if "slice" in [m.move_type for m in concept.moves] else [],
        )
        sections.append(ns)

        # EW section — through private zone
        ew = SectionCut(
            name="Private Section (East-West)",
            direction="EW",
            position=5.0,
            heights=[
                {"x": 0, "ceiling": 3.0, "label": "Master"},
                {"x": 4, "ceiling": 2.7, "label": "Bath"},
                {"x": 7, "ceiling": 3.0, "label": "Bedroom"},
            ],
            double_height=[],
            skylights=[],
        )
        sections.append(ew)

        return sections
