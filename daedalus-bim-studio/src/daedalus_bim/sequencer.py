"""DAEDALUS Spatial Sequencer — designs the experience of moving through a building."""
from __future__ import annotations
from daedalus_bim.models import (
    ClientBrief, SiteContext, DesignConcept, SpatialSequence,
    RoomRequirement, ZoneType, PrivacyLevel,
)

class SpatialSequencer:
    """Creates the experience of moving through the building.
    
    Architecture is not about rooms — it is about the JOURNEY.
    This module designs the sequence: what you see, hear, and feel
    as you move from outside to inside.
    """

    TRANSITIONS = {
        "entry": {"light": "dim", "sound": "street fading", "feeling": "anticipation"},
        "threshold": {"light": "shifting", "sound": "quieting", "feeling": "crossing"},
        "corridor": {"light": "guiding", "sound": "muted", "feeling": "directing"},
        "courtyard": {"light": "bright", "sound": "water/wind", "feeling": "release"},
        "living": {"light": "warm", "sound": "conversation", "feeling": "gathering"},
        "private": {"light": "soft", "sound": "silence", "feeling": "retreat"},
        "view": {"light": "dramatic", "sound": "nature", "feeling": "wonder"},
        "service": {"light": "functional", "sound": "quiet", "feeling": "efficient"},
    }

    def sequence(self, brief: ClientBrief, concept: DesignConcept, rooms: list) -> SpatialSequence:
        """Design the spatial sequence based on brief + concept."""
        steps = []

        # 1. APPROACH — from street to entry
        steps.append({"space": "Approach", "transition": "entry",
            "light": "natural", "sound": "street -> quiet",
            "view": "facade reveal", "duration": 5})

        # 2. THRESHOLD — the moment of crossing
        if brief.cultural_context == "iranian":
            steps.append({"space": "Hashti", "transition": "threshold",
                "light": "filtered from above", "sound": "silence",
                "view": "glimpse of courtyard", "duration": 3})
        else:
            steps.append({"space": "Entry", "transition": "threshold",
                "light": "artificial + natural", "sound": "door closing",
                "view": "interior reveal", "duration": 2})

        # 3. COURTYARD / LIVING — the heart
        if "carve" in [m.move_type for m in concept.moves]:
            steps.append({"space": "Courtyard", "transition": "courtyard",
                "light": "open sky", "sound": "water + birds",
                "view": "360 degrees", "duration": 8})
        steps.append({"space": "Living", "transition": "living",
            "light": "warm, from courtyard", "sound": "conversation",
            "view": "garden + courtyard", "duration": 15})

        # 4. SERVICE ZONE — kitchen, dining
        steps.append({"space": "Kitchen", "transition": "service",
            "light": "task lighting", "sound": "cooking sounds",
            "view": "courtyard or garden", "duration": 10})
        steps.append({"space": "Dining", "transition": "service",
            "light": "intimate", "sound": "conversation",
            "view": "garden", "duration": 8})

        # 5. PRIVATE ZONE — bedrooms
        steps.append({"space": "Corridor", "transition": "corridor",
            "light": "guiding", "sound": "silence",
            "view": "none (privacy)", "duration": 3})
        steps.append({"space": "Master Bedroom", "transition": "private",
            "light": "soft, morning sun", "sound": "silence",
            "view": "private garden", "duration": 20})

        # 6. OUTDOOR — if extensive indoor-outdoor
        if brief.indoor_outdoor == "extensive":
            steps.append({"space": "Garden", "transition": "view",
                "light": "natural, changing", "sound": "nature",
                "view": "horizon", "duration": 15})

        total_duration = sum(s.get("duration", 0) for s in steps)
        return SpatialSequence(
            name=f"Journey through {concept.name}",
            steps=steps,
            total_length=len(steps) * 3.0,  # rough estimate
            duration_seconds=total_duration * 60,  # minutes to seconds
        )

