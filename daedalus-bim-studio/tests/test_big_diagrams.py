"""DAEDALUS BIM Studio - BIG Diagram Engine Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.big.diagrams import BIGDiagramEngine, TransformType, DesignDiagram
import pytest

@pytest.fixture
def engine():
    return BIGDiagramEngine()

@pytest.fixture
def site():
    return SiteBoundary([Point(0,0), Point(30,0), Point(25,20), Point(0,20)])

# --- D1: Bounding box ---
def test_bounding_box(engine, site):
    vol = engine.create_bounding_box(site, 10.0)
    assert vol.width == 30.0
    assert vol.depth == 20.0
    assert vol.height == 10.0
    assert vol.volume_m3 == 6000.0
    assert isinstance(vol.footprint, Rect)

# --- D2: Carve courtyard ---
def test_carve_courtyard(engine, site):
    d = engine.generate_diagram('Carve', site, strategy='carve')
    assert d.result.num_volumes == 4, f"Expected 4, got {d.result.num_volumes}"
    assert len(d.result.courtyards) == 1
    assert abs(d.result.courtyards[0].width - 9.0) < 0.1
    assert abs(d.result.courtyards[0].height - 6.0) < 0.1

# --- D3: Carve south ---
def test_carve_south(engine, site):
    d = engine.generate_diagram('Carve-S', site, strategy='carve', position='south')
    assert len(d.result.courtyards) == 1

# --- D4: Stack ---
def test_stack_floors(engine, site):
    d = engine.generate_diagram('Stack', site, strategy='stack', floors=3)
    assert d.result.num_volumes == 3
    assert len(d.result.terraces) == 2

# --- D5: Loop courtyard ---
def test_loop_courtyard(engine, site):
    d = engine.generate_diagram('Loop', site, strategy='loop')
    assert d.result.num_volumes == 3
    assert len(d.result.courtyards) == 1

# --- D6: Rotate ---
def test_rotate(engine, site):
    d = engine.generate_diagram('Rot', site, strategy='rotate', angle=30)
    assert d.result.num_volumes == 1
    assert d.result.volumes[0].rotation == 30.0

# --- D7: Slope ---
def test_slope_roof(engine, site):
    d = engine.generate_diagram('Slope', site, strategy='slope')
    assert d.result.green_roof
    assert 'Sloped' in d.result.description

# --- D8: Split level ---
def test_split_level(engine, site):
    d = engine.generate_diagram('Split', site, strategy='split')
    assert d.result.split_levels
    assert d.result.num_volumes == 2
    assert d.result.volumes[0].z == 0.75

# --- D9: Combo carve+stack ---
def test_combo_carve_stack(engine, site):
    d = engine.generate_diagram('CS', site, strategy='carve+stack')
    assert d.result.num_volumes >= 1
    assert len(d.result.courtyards) == 1

# --- D10: Combo carve+split ---
def test_combo_carve_split(engine, site):
    d = engine.generate_diagram('CS2', site, strategy='carve+split')
    assert d.result.num_volumes >= 1
    assert d.result.split_levels

# --- D11: DesignDiagram structure ---
def test_design_diagram_structure(engine, site):
    d = engine.generate_diagram('Test', site, strategy='carve')
    assert d.name == 'Test'
    assert len(d.transforms) >= 2
    assert d.result is not None
    assert isinstance(d.describe(), str)

# --- D12: TransformType enum ---
def test_transform_type_enum():
    assert TransformType.STACK.value == 'stack'
    assert TransformType.CARVE.value == 'carve'

# --- D13: Site area ---
def test_site_area(site):
    assert abs(site.area - 550.0) < 1.0

# --- D14: Terrace geometry ---
def test_terrace_geometry(engine, site):
    d = engine.generate_diagram('T', site, strategy='stack', floors=2, offset_x=1.0)
    assert d.result.terraces[0].width == 29.0

# --- D15: Tiny site ---
def test_tiny_site(engine):
    tiny = SiteBoundary([Point(0,0), Point(5,0), Point(5,5), Point(0,5)])
    d = engine.generate_diagram('Tiny', tiny, strategy='carve', height=3.0)
    assert d.result.num_volumes >= 1
