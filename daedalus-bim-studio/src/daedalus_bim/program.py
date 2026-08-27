"""DAEDALUS BIM Studio - Program Scheduler

Takes a BIG diagram result (TransformedVolume) and a room list,
allocates rooms to floors based on zoning rules:
  - SERVICE (mechanical, storage) -> basement/lower
  - PUBLIC (living, dining, foyer, guest) -> ground floor
  - SEMI_PRIVATE (kitchen, family) -> ground or upper
  - PRIVATE (bedrooms, master) -> upper floor

Outputs a ProgramAllocation with floor assignments, areas, adjacencies.
"""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional
from .models import (
    RoomRequirement, ZoneType, PrivacyLevel, Orientation, Level, Rect, Point
)
from .big.diagrams import TransformedVolume


@dataclass
class FloorAllocation:
    """Rooms assigned to a single floor"""
    floor_index: int
    floor_name: str
    elevation: float
    rooms: list = field(default_factory=list)
    available_area: float = 0.0
    used_area: float = 0.0

    @property
    def utilization(self) -> float:
        return self.used_area / self.available_area if self.available_area > 0 else 0.0

    @property
    def remaining_area(self) -> float:
        return self.available_area - self.used_area


@dataclass
class ProgramAllocation:
    """Complete program allocation across all floors"""
    floors: list = field(default_factory=list)
    unplaced: list = field(default_factory=list)
    diagram: object = None
    total_area: float = 0.0
    total_used: float = 0.0

    @property
    def utilization(self) -> float:
        return self.total_used / self.total_area if self.total_area > 0 else 0.0

    @property
    def num_floors(self) -> int:
        return len(self.floors)

    @property
    def num_placed(self) -> int:
        return sum(len(f.rooms) for f in self.floors)

    def rooms_on_floor(self, floor_index: int) -> list:
        for f in self.floors:
            if f.floor_index == floor_index:
                return f.rooms
        return []

    def to_dict(self) -> dict:
        return {
            "floors": self.num_floors,
            "placed": self.num_placed,
            "unplaced": len(self.unplaced),
            "utilization": round(self.utilization, 2),
            "total_area": round(self.total_area, 1),
        }


# Zoning rules: which floor index gets which privacy level
DEFAULT_ZONING = {
    PrivacyLevel.SERVICE: 0,      # basement
    PrivacyLevel.PUBLIC: 1,       # ground floor
    PrivacyLevel.SEMI_PRIVATE: 1, # ground or upper
    PrivacyLevel.PRIVATE: 2,      # upper floor
}

# Room-specific overrides (name -> preferred floor index)
ROOM_OVERRIDES = {
    "Mechanical": 0, "Storage": 0, "Garage": 0, "Basement": 0,
    "Foyer": 1, "Living": 1, "Dining": 1, "Guest": 1, "Powder": 1,
    "Kitchen": 1, "Pantry": 1,
    "Master": 2, "Bedroom": 2, "BR2": 2, "BR3": 2, "Study": 2,
    "Family": 2, "Closet": 2,
}


class ProgramScheduler:
    """Allocates rooms to floors based on BIG diagram + zoning rules"""

    def __init__(self, zoning=None, room_overrides=None):
        self.zoning = zoning or dict(DEFAULT_ZONING)
        self.room_overrides = room_overrides or dict(ROOM_OVERRIDES)

    def _get_target_floor(self, room: RoomRequirement) -> int:
        """Determine which floor a room should go on"""
        for pattern, floor in self.room_overrides.items():
            if pattern.lower() in room.name.lower():
                return floor
        return self.zoning.get(room.privacy, 1)

    def _compute_floor_areas(self, diagram: TransformedVolume,
                              levels: list[Level]) -> dict[int, float]:
        """Compute available area per floor from diagram volumes"""
        areas: dict[int, float] = {}
        if diagram is None or not diagram.volumes:
            return areas

        for vol in diagram.volumes:
            footprint = vol.width * vol.depth
            for lv in levels:
                if vol.z <= lv.elevation < vol.top:
                    areas[lv.index] = areas.get(lv.index, 0) + footprint
                elif abs(vol.z - lv.elevation) < 0.1:
                    areas[lv.index] = areas.get(lv.index, 0) + footprint
        return areas

    def _deduct_courtyards(self, areas: dict[int, float],
                            diagram: TransformedVolume) -> dict[int, float]:
        """Subtract courtyard areas from floor areas"""
        if diagram is None:
            return areas
        result = dict(areas)
        for court in diagram.courtyards:
            court_area = court.width * court.height
            for fk in result:
                result[fk] = max(0, result[fk] - court_area)
        return result

    def allocate(self, rooms: list[RoomRequirement],
                 diagram: TransformedVolume,
                 levels: list[Level]) -> ProgramAllocation:
        """Allocate rooms to floors based on diagram + zoning"""
        alloc = ProgramAllocation(diagram=diagram)

        # Compute available areas per floor
        raw_areas = self._compute_floor_areas(diagram, levels)
        floor_areas = self._deduct_courtyards(raw_areas, diagram)

        # Create floor allocations
        for lv in levels:
            fa = FloorAllocation(
                floor_index=lv.index,
                floor_name=lv.name,
                elevation=lv.elevation,
                available_area=floor_areas.get(lv.index, 0.0))
            alloc.floors.append(fa)
            alloc.total_area += fa.available_area

        # Sort rooms: largest first, then by priority
        priority = {PrivacyLevel.PUBLIC: 0, PrivacyLevel.SERVICE: 1,
                    PrivacyLevel.SEMI_PRIVATE: 2, PrivacyLevel.PRIVATE: 3}
        sorted_rooms = sorted(rooms, key=lambda r: (-r.target_area, priority.get(r.privacy, 9)))

        # Assign rooms to floors
        for room in sorted_rooms:
            target = self._get_target_floor(room)
            placed = False

            # Try target floor first, then adjacent floors
            candidates = [target]
            for offset in [1, -1, 2, -2]:
                if target + offset >= 0 and target + offset < len(levels):
                    candidates.append(target + offset)

            for fi in candidates:
                if fi >= len(alloc.floors):
                    continue
                fa = alloc.floors[fi]
                if fa.remaining_area >= room.min_area:
                    fa.rooms.append(room)
                    fa.used_area += room.target_area
                    alloc.total_used += room.target_area
                    placed = True
                    break

            if not placed:
                alloc.unplaced.append(room)

        return alloc

    def allocate_simple(self, rooms: list[RoomRequirement],
                         num_floors: int = 2) -> ProgramAllocation:
        """Allocate without a diagram (simple zoning)"""
        levels = [Level(f"Floor {i}", i * 3000, i) for i in range(num_floors)]
        site_area = sum(r.target_area for r in rooms) * 1.3
        fake_vol = TransformedVolume(
            volumes=[type("V", (), {"x":0,"y":0,"z":0,"width":site_area**0.5,
                    "depth":site_area**0.5,"height":num_floors*3,"top":num_floors*3})()])
        return self.allocate(rooms, fake_vol, levels)
