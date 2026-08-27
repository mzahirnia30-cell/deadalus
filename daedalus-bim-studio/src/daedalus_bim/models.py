"""DAEDALUS BIM Studio - Core Data Models"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional
import json


class ZoneType(Enum):
    LIVING = "living"
    DINING = "dining"
    KITCHEN = "kitchen"
    BEDROOM = "bedroom"
    BATHROOM = "bathroom"
    FOYER = "foyer"
    CORRIDOR = "corridor"
    STORAGE = "storage"
    SERVICE = "service"
    RECREATION = "recreation"
    PARKING = "parking"
    POOL = "pool"
    GARDEN = "garden"
    TERRACE = "terrace"
    STUDY = "study"
    CLOSET = "closet"
    MECHANICAL = "mechanical"


class PrivacyLevel(Enum):
    PUBLIC = "public"        # guest, living, dining
    SEMI_PRIVATE = "semi"    # family room, kitchen
    PRIVATE = "private"      # bedrooms, master suite
    SERVICE = "service"      # kitchen service, storage, mechanical


class Orientation(Enum):
    NORTH = "north"
    SOUTH = "south"
    EAST = "east"
    WEST = "west"


@dataclass
class Point:
    x: float  # meters
    y: float  # meters

    def to_revit(self, scale: float = 304.8) -> tuple[float, float]:
        """Convert meters to Revit internal units (feet)"""
        return (self.x * scale / 304.8, self.y * scale / 304.8)

    def to_revit_mm(self) -> tuple[float, float]:
        """Keep in mm for Revit API (XYZ in mm)"""
        return (self.x * 1000, self.y * 1000)


@dataclass
class Rect:
    """Axis-aligned rectangle"""
    x: float  # left edge (meters)
    y: float  # bottom edge (meters)
    width: float
    height: float

    @property
    def x2(self) -> float:
        return self.x + self.width

    @property
    def y2(self) -> float:
        return self.y + self.height

    @property
    def center(self) -> Point:
        return Point(self.x + self.width / 2, self.y + self.height / 2)

    @property
    def area(self) -> float:
        return self.width * self.height

    def contains(self, p: Point) -> bool:
        return self.x <= p.x <= self.x2 and self.y <= p.y <= self.y2

    def overlaps(self, other: "Rect") -> bool:
        return not (self.x2 <= other.x or other.x2 <= self.x or
                    self.y2 <= other.y or other.y2 <= self.y)


@dataclass
class SiteBoundary:
    """Irregular site boundary (polygon)"""
    vertices: list[Point]  # clockwise from NW corner

    @property
    def area(self) -> float:
        """Shoelace formula"""
        n = len(self.vertices)
        a = 0.0
        for i in range(n):
            j = (i + 1) % n
            a += self.vertices[i].x * self.vertices[j].y
            a -= self.vertices[j].x * self.vertices[i].y
        return abs(a) / 2.0

    @property
    def north_edge(self) -> float:
        """Length of north edge"""
        v = self.vertices
        return ((v[1].x - v[0].x)**2 + (v[1].y - v[0].y)**2) ** 0.5

    @property
    def south_edge(self) -> float:
        v = self.vertices
        return ((v[2].x - v[3].x)**2 + (v[2].y - v[3].y)**2) ** 0.5

    def buildable_rect(self, setbacks: dict[str, float]) -> Rect:
        """Compute buildable rectangle from setbacks"""
        xs = [p.x for p in self.vertices]
        ys = [p.y for p in self.vertices]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        return Rect(
            x=min_x + setbacks.get("west", 1.5),
            y=min_y + setbacks.get("south", 3.0),
            width=(max_x - min_x) - setbacks.get("west", 1.5) - setbacks.get("east", 1.5),
            height=(max_y - min_y) - setbacks.get("south", 3.0) - setbacks.get("north", 3.0),
        )


@dataclass
class RoomRequirement:
    """A room to be placed"""
    name: str
    zone_type: ZoneType
    min_area: float  # m2
    target_area: float  # m2
    min_width: float  # m
    min_height: float  # m (depth)
    privacy: PrivacyLevel
    preferred_orientation: list[Orientation] = field(default_factory=list)
    needs_window: bool = True
    adjacent_to: list[str] = field(default_factory=list)  # names of rooms
    avoid_adjacent: list[str] = field(default_factory=list)


@dataclass
class RoomPlacement:
    """Placed room with coordinates"""
    requirement: RoomRequirement
    rect: Rect
    floor: int  # 0=GF, 1=FF, etc.

    @property
    def name(self) -> str:
        return self.requirement.name

    @property
    def area(self) -> float:
        return self.rect.area


@dataclass
class Wall:
    start: Point
    end: Point
    height: float = 3.0  # meters
    thickness: float = 0.2  # meters
    wall_type: str = "Generic - 200mm"
    level: int = 0


@dataclass
class Floor:
    boundary: list[Point]
    level: int = 0
    floor_type: str = "Concrete - 300mm"
    thickness: float = 0.3


@dataclass
class Door:
    position: Point
    host_wall: Optional[int] = None  # wall index
    width: float = 0.9
    height: float = 2.1
    family: str = "KAKTUS-DOOR-STAIR-1000x2100"
    level: int = 0


@dataclass
class Window:
    position: Point
    host_wall: Optional[int] = None
    width: float = 1.8
    height: float = 1.4
    sill_height: float = 0.9
    family: str = "KAKTUS-WIN-1800x1400"
    level: int = 0


@dataclass
class Level:
    name: str
    elevation: float  # meters
    index: int


@dataclass
class Grid:
    name: str
    start: Point
    end: Point


@dataclass
class FloorPlan:
    """Complete floor plan solution"""
    site: SiteBoundary
    levels: list[Level]
    rooms: list[RoomPlacement]
    walls: list[Wall]
    floors: list[Floor]
    doors: list[Door]
    windows: list[Window]
    grids: list[Grid]

    def rooms_on_floor(self, floor: int) -> list[RoomPlacement]:
        return [r for r in self.rooms if r.floor == floor]

    def to_dict(self) -> dict:
        return {
            "site_area": self.site.area,
            "levels": len(self.levels),
            "rooms": len(self.rooms),
            "walls": len(self.walls),
            "floors": len(self.floors),
            "doors": len(self.doors),
            "windows": len(self.windows),
            "grids": len(self.grids),
        }



@dataclass
class ClientBrief:
    """WHO lives here? WHAT do they need?
    
    This is the starting point of every real architectural project.
    The architect asks these questions BEFORE drawing a single line.
    """
    # WHO
    family_size: int = 2
    ages: list = field(default_factory=list)  # [35, 32, 5] — ages of family members
    lifestyle: str = "family"  # family, couple, single, multi-generational, retiree
    accessibility: bool = False  # wheelchair, elderly, child-safe
    work_from_home: bool = False
    pets: list = field(default_factory=list)  # ["dog", "cat"]
    
    # WHAT — not rooms, but experiences
    daily_routines: list = field(default_factory=list)  # ["morning_walk", "evening_tea", "reading"]
    spatial_feel: str = "open"  # open, enclosed, flowing, layered
    indoor_outdoor: str = "medium"  # minimal, medium, extensive — how much outdoor living?
    privacy_level: str = "medium"  # high, medium, low — from neighbors
    view_priorities: list = field(default_factory=list)  # ["garden", "mountain", "sunset"]
    
    # WHERE — site context
    climate: str = "hot_dry"  # hot_dry, hot_humid, cold, temperate
    cultural_context: str = "iranian"  # iranian, japanese, modern, etc.
    street_side: str = "south"  # which side faces the street
    noise_sources: list = field(default_factory=list)  # ["highway", "neighbors"]
    
    # HOW MUCH
    budget_level: str = "standard"  # economy, standard, luxury
    max_floors: int = 2
    
    # SPECIAL NEEDS
    special_rooms: list = field(default_factory=list)  # ["prayer_room", "home_theater", "gym"]
    must_have: list = field(default_factory=list)  # ["courtyard", "pool", "garden"]
    must_not_have: list = field(default_factory=list)  # ["basement"]


@dataclass
class SiteContext:
    """WHAT does the land tell us?
    
    A real architect reads the land before designing.
    This goes beyond geometry — it's about understanding the place.
    """
    # SUN
    sun_path: dict = field(default_factory=dict)  # {hour: angle} — where the sun is
    best_sun_orientation: str = "south"  # which side gets the best sun
    shade_areas: list = field(default_factory=list)  # areas that are always shaded
    
    # WIND
    prevailing_wind: str = "south"  # where wind comes from
    wind_shelter_needed: bool = False
    
    # VIEWS
    good_views: list = field(default_factory=list)  # ["south", "west"] — where to look
    bad_views: list = field(default_factory=list)  # ["north"] — what to hide
    
    # NOISE
    noise_level: dict = field(default_factory=dict)  # {direction: dB} — where noise comes from
    quiet_sides: list = field(default_factory=list)  # sides away from noise
    
    # ACCESS
    street_access: str = "south"  # where the street is
    entry_direction: str = "south"  # where you enter from
    vehicle_access: str = "south"  # where cars enter
    
    # TOPOGRAPHY
    slope: float = 0.0  # degrees — is the site flat or sloped?
    slope_direction: str = ""  # which way does it slope?
    drainage: str = "natural"  # natural, needs_grading
    
    # VEGETATION
    trees_to_keep: list = field(default_factory=list)  # large trees to preserve
    existing_structures: list = field(default_factory=list)  # buildings to keep/demolish
    
    # NEIGHBORS
    adjacent_buildings: list = field(default_factory=list)  # what's around us
    height_restrictions: float = 12.0  # max height due to neighbors/shadows
