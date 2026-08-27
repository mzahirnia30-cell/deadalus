"""DAEDALUS BIM Studio - Facade Generator Tests (pytest)."""
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.facade.generator import FacadeGenerator
from daedalus_bim.facade.models import (
    FacadeStrategy, PanelShape, FacadePanel, FacadeCurve,
    FacadeMaterial, ParametricControl, FacadeResult,
)
from daedalus_bim.pritzker.principles import (
    DesignDNA, PritzkerPrinciple, PrincipleScore,
    create_default_dna, get_architect_profile,
)
import pytest


# ---- Fixtures ----

@pytest.fixture
def site():
    return SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)])

@pytest.fixture
def plan(site):
    """Minimal 2-room floor plan for facade testing."""
    rooms = [
        RoomPlacement(
            RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
            Rect(0, 0, 8, 6), floor=0,
        ),
        RoomPlacement(
            RoomRequirement('B', ZoneType.BEDROOM, 10, 14, 3, 4, PrivacyLevel.PRIVATE, [], True, []),
            Rect(9, 0, 6, 5), floor=0,
        ),
    ]
    walls = [
        Wall(Point(0,0), Point(16,0), height=3.0),
        Wall(Point(0,6), Point(16,6), height=3.0),
        Wall(Point(0,0), Point(0,6), height=3.0),
        Wall(Point(16,0), Point(16,6), height=3.0),
    ]
    floors = [Floor([Point(0,0), Point(16,0), Point(16,6), Point(0,6)], level=0)]
    levels = [Level('Ground', 0, 0), Level('First', 3200, 1), Level('Roof', 6400, 2)]
    return FloorPlan(site=site, levels=levels, rooms=rooms, walls=walls,
                     floors=floors, doors=[], windows=[], grids=[])

@pytest.fixture
def gen():
    return FacadeGenerator()


# ---- Tests: Basic generation ----

def test_import():
    assert True

def test_default_generation(gen, plan):
    result = gen.generate(plan)
    assert isinstance(result, FacadeResult)
    assert result.panel_count > 0
    assert result.total_area > 0

def test_panels_have_valid_geometry(gen, plan):
    result = gen.generate(plan)
    for p in result.panels:
        assert p.width > 0
        assert p.height > 0
        assert p.x >= 0
        assert p.y >= 0

def test_panel_count_matches_grid(gen, plan):
    result = gen.generate(plan)
    # Should have roughly (width/pw) * (height/ph) panels
    assert result.panel_count >= 4


# ---- Tests: Strategy selection ----

def test_arcade_strategy(gen, plan):
    dna = create_default_dna("test")
    # Boost courtyard → arcade
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.COURTYARD_VOID:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert result.strategy == FacadeStrategy.ARCADE

def test_shell_strategy(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.STRUCTURAL_POETRY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert result.strategy == FacadeStrategy.SHELL

def test_curtain_strategy(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.LIGHT_MASTERY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert result.strategy == FacadeStrategy.CURTAIN

def test_lattice_strategy(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.COMMUNITY_FOCUS:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert result.strategy == FacadeStrategy.LATTICE

def test_rammed_strategy(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.MATERIAL_HONESTY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert result.strategy == FacadeStrategy.RAMMED


# ---- Tests: Curves ----

def test_shell_has_curves(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.STRUCTURAL_POETRY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert len(result.curves) >= 2  # shell_top + shell_mid

def test_arcade_has_arch_curves(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.COURTYARD_VOID:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert len(result.curves) >= 1

def test_curtain_no_curves(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.LIGHT_MASTERY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    assert len(result.curves) == 0


# ---- Tests: Materials ----

def test_shell_material(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.STRUCTURAL_POETRY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    mat_names = [m.name for m in result.materials]
    assert "fiberglass_shell" in mat_names

def test_rammed_material(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.MATERIAL_HONESTY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    mat_names = [m.name for m in result.materials]
    assert "rammed_earth" in mat_names

def test_south_facade_has_wood_accent(gen, plan):
    result = gen.generate(plan, facade_orientation="south")
    mat_names = [m.name for m in result.materials]
    assert "wood_accent" in mat_names


# ---- Tests: Controls ----

def test_controls_present(gen, plan):
    result = gen.generate(plan)
    assert len(result.controls) == 5
    control_names = [c.name for c in result.controls]
    assert "panel_width" in control_names
    assert "curvature" in control_names

def test_light_mastery_increases_perforation(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.LIGHT_MASTERY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    perf = [c for c in result.controls if c.name == "perforation"][0]
    assert perf.value >= 0.5  # boosted by light mastery


# ---- Tests: Serialization ----

def test_facade_result_to_dict(gen, plan):
    result = gen.generate(plan)
    d = result.to_dict()
    assert "strategy" in d
    assert "panel_count" in d
    assert "total_area" in d
    assert "controls" in d

def test_panel_to_dict(gen, plan):
    result = gen.generate(plan)
    d = result.panels[0].to_dict()
    assert "x" in d
    assert "y" in d
    assert "shape" in d

def test_curve_to_dict(gen, plan):
    dna = create_default_dna("test")
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.STRUCTURAL_POETRY:
            s.score = 1.0
    result = gen.generate(plan, dna=dna)
    d = result.curves[0].to_dict()
    assert "points" in d
    assert "curve_type" in d


# ---- Tests: Edge cases ----

def test_minimal_plan(gen, site):
    plan = FloorPlan(site=site, levels=[Level('G', 0, 0)],
                     rooms=[], walls=[], floors=[], doors=[], windows=[], grids=[])
    result = gen.generate(plan)
    assert result.panel_count > 0  # still generates facade

def test_custom_height(gen, plan):
    result = gen.generate(plan, height=12.0)
    # All panels should fit within 12m height
    max_y = max(p.y + p.height for p in result.panels)
    assert max_y <= 12.1  # small tolerance

def test_avg_panel_area(gen, plan):
    result = gen.generate(plan)
    assert result.avg_panel_area > 0
    assert result.avg_panel_area < 100  # sanity
