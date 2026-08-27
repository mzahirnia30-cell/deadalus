"""DAEDALUS Narrative Generator."""
from __future__ import annotations
from daedalus_bim.models import ClientBrief, SiteContext, DesignConcept, SpatialSequence, NarrativeReport, FloorPlan

class NarrativeGenerator:
    def generate(self, brief, site, concept, journey, sections, plan=None):
        ages = brief.ages or [30] * brief.family_size
        adults = sum(1 for a in ages if a >= 18)
        children = sum(1 for a in ages if a < 18)
        fam = []
        if adults: fam.append(str(adults) + " adult" + ("s" if adults>1 else ""))
        if children: fam.append(str(children) + " child" + ("ren" if children>1 else ""))
        fam_str = ", ".join(fam) if fam else str(brief.family_size) + " people"

        client = "A " + brief.lifestyle + " home for " + str(brief.family_size) + " people (" + fam_str + "). "
        client += "They want " + brief.spatial_feel + " spaces with " + brief.indoor_outdoor + " indoor-outdoor connection."
        if brief.work_from_home: client += " One member works from home."
        if brief.must_have: client += " Must have: " + ", ".join(brief.must_have) + "."

        site_s = "The site is in a " + brief.climate + " climate, " + brief.cultural_context + " context. "
        site_s += "Best sun from the " + site.best_sun_orientation + "."
        if site.good_views: site_s += " Good views to the " + ", ".join(site.good_views) + "."

        moves_str = ", ".join(m.move_type for m in concept.moves)
        mats_str = ", ".join(concept.materials)
        conc = concept.narrative + " The building uses " + moves_str + " as primary spatial moves. "
        conc += "Materials: " + mats_str + ". The building " + concept.relationship_to_land + "."

        spatial = "The journey begins at the street. "
        for s in journey.steps:
            sp = s.get("space","?"); lt = s.get("light","?"); sd = s.get("sound","?"); vw = s.get("view","?")
            spatial += "Moving into " + sp + ", the light becomes " + lt + ", the sound " + sd + ", and you see " + vw + ". "

        mat = "The palette is " + mats_str + "."
        if brief.budget_level == "luxury": mat += " Premium materials selected for beauty and longevity."

        sus = "Designed for " + brief.climate + " climate. "
        if "carve" in [m.move_type for m in concept.moves]:
            sus += "Courtyard provides natural cooling and ventilation. "
        sus += "Thermal mass from solid walls stabilizes indoor temperature."

        return NarrativeReport(
            project_name="Home for " + fam_str,
            client_summary=client, site_story=site_s, concept=conc,
            spatial_narrative=spatial, material_story=mat, sustainability_story=sus,
            sections={"plan":"Auto-generated","section":"See cuts","elevation":"See facades"},
        )
