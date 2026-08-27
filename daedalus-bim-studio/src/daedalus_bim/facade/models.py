"""DAEDALUS BIM Studio - Facade Data Models."""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


class FacadeStrategy(Enum):
    ARCADE = "arcade"        # Repeated arches/columns (Ando, Barragan)
    LATTICE = "lattice"      # Perforated screen (Kere, Aravena)
    SHELL = "shell"          # Curved shell surface (Hadid, Gehry)
    CURTAIN = "curtain"      # Glass curtain wall (Foster, Piano)
    CANTILEVER = "cantilever" # Overhanging volumes (Zaha, BIG)
    RAMMED = "rammed"        # Rammed earth layers (Kere, Aravena)


class PanelShape(Enum):
    RECTANGLE = "rectangle"
    TRAPEZOID = "trapezoid"
    TRIANGLE = "triangle"
    ARC = "arc"
    FREEFORM = "freeform"


@dataclass
class FacadePanel:
    """A single facade panel element."""
    index: int
    x: float           # left edge (m)
    y: float           # bottom edge (m)
    width: float       # m
    height: float      # m
    shape: PanelShape = PanelShape.RECTANGLE
    depth: float = 0.0        # offset from facade plane (m)
    rotation: float = 0.0     # degrees
    material: str = "concrete"
    opacity: float = 1.0      # 0=transparent, 1=solid
    parametric_u: float = 0.0 # u-parameter (0-1 along width)
    parametric_v: float = 0.0 # v-parameter (0-1 along height)

    @property
    def area(self) -> float:
        return self.width * self.height

    @property
    def center_x(self) -> float:
        return self.x + self.width / 2

    @property
    def center_y(self) -> float:
        return self.y + self.height / 2

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "x": round(self.x, 3),
            "y": round(self.y, 3),
            "width": round(self.width, 3),
            "height": round(self.height, 3),
            "shape": self.shape.value,
            "depth": round(self.depth, 3),
            "rotation": round(self.rotation, 1),
            "material": self.material,
            "opacity": round(self.opacity, 2),
        }


@dataclass
class FacadeCurve:
    """A parametric curve on the facade."""
    name: str
    points: list[tuple[float, float]]  # (x, y) control points
    curve_type: str = "bezier"  # bezier, arc, spline
    tension: float = 0.5

    @property
    def num_points(self) -> int:
        return len(self.points)

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "points": [(round(x,3), round(y,3)) for x, y in self.points],
            "curve_type": self.curve_type,
            "num_points": self.num_points,
        }


@dataclass
class FacadeMaterial:
    """Material specification for facade."""
    name: str
    base_color: str = "#888888"
    roughness: float = 0.5
    metallic: float = 0.0
    transparency: float = 0.0
    texture: str = ""
    revit_material: str = "Default"

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "base_color": self.base_color,
            "roughness": self.roughness,
            "metallic": self.metallic,
            "transparency": self.transparency,
            "revit_material": self.revit_material,
        }


@dataclass
class ParametricControl:
    """Tunable parameter for the facade."""
    name: str
    value: float
    min_val: float = 0.0
    max_val: float = 1.0
    step: float = 0.01
    description: str = ""

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "value": round(self.value, 4),
            "min": self.min_val,
            "max": self.max_val,
            "description": self.description,
        }


@dataclass
class FacadeResult:
    """Complete facade generation result."""
    strategy: FacadeStrategy
    panels: list[FacadePanel] = field(default_factory=list)
    curves: list[FacadeCurve] = field(default_factory=list)
    materials: list[FacadeMaterial] = field(default_factory=list)
    controls: list[ParametricControl] = field(default_factory=list)
    total_area: float = 0.0
    panel_count: int = 0
    description: str = ""

    @property
    def avg_panel_area(self) -> float:
        if not self.panels:
            return 0.0
        return sum(p.area for p in self.panels) / len(self.panels)

    @property
    def avg_depth(self) -> float:
        if not self.panels:
            return 0.0
        return sum(abs(p.depth) for p in self.panels) / len(self.panels)

    def to_dict(self) -> dict:
        return {
            "strategy": self.strategy.value,
            "panel_count": len(self.panels),
            "total_area": round(self.total_area, 2),
            "avg_panel_area": round(self.avg_panel_area, 2),
            "avg_depth": round(self.avg_depth, 3),
            "curve_count": len(self.curves),
            "material_count": len(self.materials),
            "controls": [c.to_dict() for c in self.controls],
            "description": self.description,
        }
