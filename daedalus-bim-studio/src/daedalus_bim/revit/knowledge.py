"""DAEDALUS Architect Knowledge Base."""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum

class ZoneType(Enum):
    PUBLIC = "public"
    PRIVATE = "private"
    SERVICE = "service"
    OUTDOOR = "outdoor"
    TRANSITION = "transition"

class ClimateStrategy(Enum):
    HOT_DRY = "hot_dry"
    HOT_HUMID = "hot_humid"
    COLD = "cold"
    TEMPERATE = "temperate"

@dataclass
class SpatialRule:
    name: str
    description: str
    min_value: float
    unit: str = "m"

@dataclass
class DesignPattern:
    name: str
    description: str
    zones: list
    spatial_moves: list
    climate: list
    cultural_origin: str = ""

class ArchitectKnowledge:
    def __init__(self):
        self.rules = {
            "spatial": [
                SpatialRule("min_bedroom", "Min bedroom", 12.0, "m2"),
                SpatialRule("min_living", "Min living", 15.0, "m2"),
                SpatialRule("min_kitchen", "Min kitchen", 8.0, "m2"),
                SpatialRule("min_corridor", "Min corridor", 1.2, "m"),
                SpatialRule("min_door", "Min door", 0.9, "m"),
            ],
            "iranian": [
                SpatialRule("hashti", "Threshold", 1, "bool"),
                SpatialRule("courtyard_min", "Min courtyard", 16.0, "m2"),
            ]
        }
        self.patterns = [
            DesignPattern("courtyard_plan", "Central courtyard", [ZoneType.PRIVATE, ZoneType.PUBLIC], ["carve_courtyard"], [ClimateStrategy.HOT_DRY], "Iranian"),
            DesignPattern("split_level", "Half-level offsets", [ZoneType.PRIVATE], ["split_level"], [ClimateStrategy.TEMPERATE], "BIG"),
            DesignPattern("carve", "Subtract voids", [ZoneType.PRIVATE], ["carve_courtyard", "light_slot"], [ClimateStrategy.HOT_DRY], "Ando/BIG"),
            DesignPattern("threshold_sequence", "Public to private", [ZoneType.TRANSITION], ["create_threshold"], [ClimateStrategy.HOT_DRY], "Iranian/Islamic"),
            DesignPattern("frame_view", "View framing", [ZoneType.PUBLIC], ["create_framed_view"], [ClimateStrategy.TEMPERATE], "Zumthor"),
            DesignPattern("brise_soleil", "Sun breakers", [ZoneType.PUBLIC], ["create_brise_soleil"], [ClimateStrategy.HOT_DRY], "Le Corbusier"),
        ]

    def suggest_patterns(self, climate=None, zones=None, site_area=None):
        results = []
        for p in self.patterns:
            score = 0
            if climate and climate in p.climate: score += 2
            if zones: score += len(set(zones) & set(p.zones))
            if site_area and site_area > 300 and "courtyard" in p.name: score += 1
            if score > 0: results.append((score, p))
        results.sort(key=lambda x: -x[0])
        return [s[1] for s in results]

    def check_rules(self, rooms, doors=None, windows=None):
        violations = []
        for room in rooms:
            name = room.get("name", "").lower()
            area = room.get("area", 0)
            for rule in self.rules["spatial"]:
                key = rule.name.split("_")[-1]
                if key in name and 0 < area < rule.min_value:
                    violations.append({"rule": rule.name, "room": room.get("name"), "actual": area, "required": rule.min_value})
        return violations