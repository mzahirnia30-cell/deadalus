"""DAEDALUS BIM Studio - Parametric Facade Generator.

Generates parametric facades based on:
- FloorPlan geometry (wall positions, room layout)
- SiteBoundary (orientation, setbacks)
- Pritzker DesignDNA (architectural style)
- Climate and material constraints

Strategies:
- Arcade: repeated arches/columns (Ando, Barragan)
- Lattice: perforated screen patterns (Kere, Aravena)
- Shell: curved shell surfaces (Hadid, Gehry)
- Curtain: glass curtain wall (Foster, Piano)
- Cantilever: overhanging volumes (Zaha, BIG)
- Rammed: rammed earth layers (Kere, Aravena)
"""
from __future__ import annotations
import math
from typing import Optional

from daedalus_bim.models import FloorPlan, SiteBoundary, Rect, Point, Wall
from daedalus_bim.pritzker.principles import DesignDNA, PritzkerPrinciple
from daedalus_bim.facade.models import (
    FacadeStrategy, PanelShape, FacadePanel, FacadeCurve,
    FacadeMaterial, ParametricControl, FacadeResult,
)


class FacadeGenerator:
    """Parametric facade generator driven by DesignDNA."""

    def __init__(self):
        self._default_controls = [
            ParametricControl("panel_width", 1.5, 0.5, 3.0, 0.1, "Width of each panel module"),
            ParametricControl("panel_height", 3.0, 2.5, 4.0, 0.1, "Height of each panel module"),
            ParametricControl("depth_amplitude", 0.3, 0.0, 1.0, 0.05, "Max depth variation"),
            ParametricControl("perforation", 0.3, 0.0, 0.8, 0.05, "Lattice hole ratio"),
            ParametricControl("curvature", 0.5, 0.0, 1.0, 0.05, "Shell curve intensity"),
        ]

    # ------------------------------------------------------------------ #
    #  PUBLIC API                                                         #
    # ------------------------------------------------------------------ #

    def generate(
        self,
        plan: FloorPlan,
        dna: Optional[DesignDNA] = None,
        facade_orientation: str = "south",
        height: Optional[float] = None,
    ) -> FacadeResult:
        """Generate facade for the given plan and DNA.

        Args:
            plan: Complete floor plan
            dna: DesignDNA (if None, uses default)
            facade_orientation: Which facade to generate
            height: Override height (auto-detected from levels if None)
        """
        strategy = self._select_strategy(dna)
        facade_width = self._compute_width(plan, facade_orientation)
        if height is None:
            height = self._compute_height(plan)
        controls = self._make_controls(dna)
        pw = controls[0].value   # panel_width
        ph = controls[1].value   # panel_height
        depth_amp = controls[2].value
        perforation = controls[3].value
        curvature = controls[4].value

        panels = self._generate_panels(
            strategy, facade_width, height, pw, ph,
            depth_amp, perforation, curvature,
        )
        curves = self._generate_curves(strategy, facade_width, height, curvature)
        materials = self._select_materials(dna, facade_orientation)
        total_area = sum(p.area for p in panels)

        return FacadeResult(
            strategy=strategy,
            panels=panels,
            curves=curves,
            materials=materials,
            controls=controls,
            total_area=total_area,
            panel_count=len(panels),
            description=self._describe(strategy, len(panels), total_area),
        )

    def select_strategy_for_dna(self, dna: Optional[DesignDNA] = None) -> FacadeStrategy:
        """Public wrapper to select strategy from DNA."""
        return self._select_strategy(dna)

    # ------------------------------------------------------------------ #
    #  STRATEGY SELECTION                                                 #
    # ------------------------------------------------------------------ #

    def _select_strategy(self, dna: Optional[DesignDNA]) -> FacadeStrategy:
        if dna is None:
            return FacadeStrategy.ARCADE

        scores = {s.principle: s.weighted_score for s in dna.scores}
        top = max(scores, key=scores.get)

        strategy_map = {
            PritzkerPrinciple.STRUCTURAL_POETRY: FacadeStrategy.SHELL,
            PritzkerPrinciple.LIGHT_MASTERY: FacadeStrategy.CURTAIN,
            PritzkerPrinciple.MATERIAL_HONESTY: FacadeStrategy.RAMMED,
            PritzkerPrinciple.COURTYARD_VOID: FacadeStrategy.ARCADE,
            PritzkerPrinciple.COMMUNITY_FOCUS: FacadeStrategy.LATTICE,
            PritzkerPrinciple.SITE_SENSITIVITY: FacadeStrategy.CANTILEVER,
            PritzkerPrinciple.HUMAN_SCALE: FacadeStrategy.ARCADE,
            PritzkerPrinciple.CULTURAL_IDENTITY: FacadeStrategy.RAMMED,
            PritzkerPrinciple.PROCESS_DRIVEN: FacadeStrategy.SHELL,
            PritzkerPrinciple.SIMPLICITY_COMPLEXITY: FacadeStrategy.CURTAIN,
            PritzkerPrinciple.SUSTAINABILITY: FacadeStrategy.LATTICE,
            PritzkerPrinciple.VITRUVIAN_BALANCE: FacadeStrategy.ARCADE,
        }
        return strategy_map.get(top, FacadeStrategy.ARCADE)

    # ------------------------------------------------------------------ #
    #  GEOMETRY HELPERS                                                    #
    # ------------------------------------------------------------------ #

    def _compute_width(self, plan: FloorPlan, orientation: str) -> float:
        """Estimate facade width from wall geometry."""
        if not plan.walls:
            return 20.0  # default
        if orientation in ("south", "north"):
            xs = [w.start.x for w in plan.walls] + [w.end.x for w in plan.walls]
            return max(xs) - min(xs) if xs else 20.0
        else:
            ys = [w.start.y for w in plan.walls] + [w.end.y for w in plan.walls]
            return max(ys) - min(ys) if ys else 15.0

    def _compute_height(self, plan: FloorPlan) -> float:
        """Total building height from levels."""
        if len(plan.levels) < 2:
            return 3.0
        elevations = sorted(set(l.elevation for l in plan.levels))
        # Levels may be in mm (e.g. 3000) or m (e.g. 3.0); normalize to meters
        max_elev = elevations[-1]
        min_elev = elevations[0]
        if max_elev > 100:  # likely mm
            max_elev /= 1000.0
            min_elev /= 1000.0
        return max_elev - min_elev + 3.0  # +3 for top floor

    # ------------------------------------------------------------------ #
    #  PANEL GENERATION                                                   #
    # ------------------------------------------------------------------ #

    def _generate_panels(
        self,
        strategy: FacadeStrategy,
        width: float, height: float,
        pw: float, ph: float,
        depth_amp: float, perforation: float, curvature: float,
    ) -> list[FacadePanel]:
        panels = []
        idx = 0
        cols = max(1, int(math.ceil(width / pw)))
        rows = max(1, int(math.ceil(height / ph)))

        for row in range(rows):
            for col in range(cols):
                u = col / max(cols - 1, 1)
                v = row / max(rows - 1, 1)
                px = col * pw
                py = row * ph
                pw_actual = min(pw, width - px)
                ph_actual = min(ph, height - py)
                if pw_actual <= 0 or ph_actual <= 0:
                    continue

                shape, depth, rotation, opacity = self._panel_attributes(
                    strategy, u, v, depth_amp, perforation, curvature, cols, rows
                )
                mat = self._panel_material(strategy, u, v)

                panels.append(FacadePanel(
                    index=idx, x=px, y=py,
                    width=pw_actual, height=ph_actual,
                    shape=shape, depth=depth, rotation=rotation,
                    material=mat, opacity=opacity,
                    parametric_u=u, parametric_v=v,
                ))
                idx += 1
        return panels

    def _panel_attributes(
        self, strategy: FacadeStrategy,
        u: float, v: float,
        depth_amp: float, perforation: float, curvature: float,
        cols: int, rows: int,
    ) -> tuple[PanelShape, float, float, float]:
        """Return (shape, depth, rotation, opacity) for one panel."""
        if strategy == FacadeStrategy.ARCADE:
            shape = PanelShape.ARC
            depth = depth_amp * math.sin(u * math.pi)
            rotation = 0.0
            opacity = 1.0
        elif strategy == FacadeStrategy.LATTICE:
            shape = PanelShape.RECTANGLE
            depth = 0.0
            rotation = 0.0
            # Perforation: alternate solid/hole
            is_hole = ((int(u * cols) + int(v * rows)) % 3 == 0)
            opacity = 0.0 if is_hole else 1.0
        elif strategy == FacadeStrategy.SHELL:
            shape = PanelShape.FREEFORM
            depth = curvature * math.sin(u * math.pi) * math.cos(v * math.pi)
            rotation = 10.0 * math.sin(u * 2 * math.pi)
            opacity = 0.9
        elif strategy == FacadeStrategy.CURTAIN:
            shape = PanelShape.RECTANGLE
            depth = 0.0
            rotation = 0.0
            opacity = 0.3  # glass
        elif strategy == FacadeStrategy.CANTILEVER:
            shape = PanelShape.RECTANGLE
            depth = depth_amp * (1.0 if v > 0.5 else 0.0)
            rotation = 0.0
            opacity = 1.0
        elif strategy == FacadeStrategy.RAMMED:
            shape = PanelShape.RECTANGLE
            depth = 0.05 * math.sin(v * rows * 0.5)
            rotation = 0.0
            opacity = 1.0
        else:
            shape = PanelShape.RECTANGLE
            depth = 0.0
            rotation = 0.0
            opacity = 1.0
        return shape, depth, rotation, opacity

    def _panel_material(self, strategy: FacadeStrategy, u: float, v: float) -> str:
        if strategy == FacadeStrategy.RAMMED:
            return "rammed_earth"
        if strategy == FacadeStrategy.CURTAIN:
            return "glass"
        if strategy == FacadeStrategy.LATTICE:
            return "perforated_metal"
        if strategy == FacadeStrategy.SHELL:
            return "fiberglass"
        return "concrete"

    # ------------------------------------------------------------------ #
    #  CURVE GENERATION                                                   #
    # ------------------------------------------------------------------ #

    def _generate_curves(
        self, strategy: FacadeStrategy,
        width: float, height: float, curvature: float,
    ) -> list[FacadeCurve]:
        curves = []
        if strategy == FacadeStrategy.SHELL:
            # Top edge curve
            pts = []
            for i in range(9):
                t = i / 8.0
                x = t * width
                y = height + curvature * 1.5 * math.sin(t * math.pi)
                pts.append((round(x, 3), round(y, 3)))
            curves.append(FacadeCurve("shell_top", pts, "bezier", curvature))
            # Mid-height wave
            pts2 = []
            for i in range(9):
                t = i / 8.0
                x = t * width
                y = height * 0.5 + curvature * 0.8 * math.sin(t * 2 * math.pi)
                pts2.append((round(x, 3), round(y, 3)))
            curves.append(FacadeCurve("shell_mid", pts2, "spline", curvature))
        elif strategy == FacadeStrategy.ARCADE:
            # Arch curves
            arch_width = width / max(1, int(width / 3.0))
            n_arches = max(1, int(width / arch_width))
            for i in range(n_arches):
                cx = (i + 0.5) * arch_width
                pts = []
                for j in range(9):
                    t = j / 8.0
                    angle = math.pi * t
                    x = cx + (arch_width * 0.45) * math.cos(math.pi - angle)
                    y = height * 0.7 + (arch_width * 0.4) * math.sin(angle)
                    pts.append((round(x, 3), round(y, 3)))
                curves.append(FacadeCurve(f"arch_{i}", pts, "arc", 0.5))
        elif strategy == FacadeStrategy.CANTILEVER:
            # Cantilever edge
            pts = [(0, height * 0.6), (width * 0.3, height * 0.6 + 0.5),
                   (width * 0.7, height * 0.6 + 0.5), (width, height * 0.6)]
            curves.append(FacadeCurve("cantilever_edge", pts, "bezier", 0.3))
        return curves

    # ------------------------------------------------------------------ #
    #  MATERIALS                                                          #
    # ------------------------------------------------------------------ #

    def _select_materials(self, dna: Optional[DesignDNA], orientation: str) -> list[FacadeMaterial]:
        strategy = self._select_strategy(dna)
        mat_map = {
            FacadeStrategy.ARCADE: [
                FacadeMaterial("arch_concrete", "#A0A0A0", 0.7, 0.0, 0.0, revit_material="Concrete - Cast-in-Place"),
            ],
            FacadeStrategy.LATTICE: [
                FacadeMaterial("perforated_metal", "#C0C0C0", 0.3, 0.6, 0.0, revit_material="Stainless Steel"),
            ],
            FacadeStrategy.SHELL: [
                FacadeMaterial("fiberglass_shell", "#E8E8E8", 0.2, 0.0, 0.1, revit_material="Fiberglass"),
            ],
            FacadeStrategy.CURTAIN: [
                FacadeMaterial("glass_panel", "#AADDFF", 0.1, 0.0, 0.7, revit_material="Glass - Clear"),
            ],
            FacadeStrategy.CANTILEVER: [
                FacadeMaterial("exposed_concrete", "#909090", 0.8, 0.0, 0.0, revit_material="Concrete - Exposed"),
            ],
            FacadeStrategy.RAMMED: [
                FacadeMaterial("rammed_earth", "#B87333", 0.9, 0.0, 0.0, revit_material="Rammed Earth"),
            ],
        }
        mats = mat_map.get(strategy, mat_map[FacadeStrategy.ARCADE])
        # Add accent material
        if orientation in ("south", "east"):
            mats.append(FacadeMaterial("wood_accent", "#8B6914", 0.6, 0.0, 0.0, revit_material="Wood - Siding"))
        return mats

    # ------------------------------------------------------------------ #
    #  CONTROLS                                                           #
    # ------------------------------------------------------------------ #

    def _make_controls(self, dna: Optional[DesignDNA]) -> list[ParametricControl]:
        controls = [ParametricControl(c.name, c.value, c.min_val, c.max_val, c.step, c.description)
                    for c in self._default_controls]
        if dna is None:
            return controls
        scores = {s.principle: s.weighted_score for s in dna.scores}
        # Adjust controls based on DNA
        if scores.get(PritzkerPrinciple.LIGHT_MASTERY, 0) > 0.7:
            controls[3].value = 0.5  # more perforation for light
        if scores.get(PritzkerPrinciple.STRUCTURAL_POETRY, 0) > 0.7:
            controls[4].value = 0.8  # more curvature
        if scores.get(PritzkerPrinciple.HUMAN_SCALE, 0) > 0.7:
            controls[0].value = 1.2  # smaller panels
            controls[1].value = 2.8
        if scores.get(PritzkerPrinciple.SUSTAINABILITY, 0) > 0.7:
            controls[2].value = 0.5  # moderate depth
        return controls

    # ------------------------------------------------------------------ #
    #  DESCRIPTION                                                        #
    # ------------------------------------------------------------------ #

    def _describe(self, strategy: FacadeStrategy, n_panels: int, total_area: float) -> str:
        return (
            f"Facade strategy: {strategy.value} | "
            f"{n_panels} panels | "
            f"total area: {total_area:.1f} m2"
        )
