"""DAEDALUS BIM Studio - MIMO Plugin Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.mimo_plugin import MIMOPlugin, MIMOResponse
from daedalus_bim.pritzker.principles import DesignDNA
import pytest

@pytest.fixture
def site():
    return SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)])

@pytest.fixture
def rooms():
    return [
        RoomRequirement('L', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('B', ZoneType.BEDROOM, 12, 15, 3, 3, PrivacyLevel.PRIVATE, [], True, []),
    ]

@pytest.fixture
def plugin():
    return MIMOPlugin()

def test_import(plugin):
    assert plugin is not None

def test_build_prompt(plugin, site, rooms):
    prompt, dna = plugin.build_prompt(site, rooms, 'ando')
    assert len(prompt) > 0
    assert isinstance(dna, DesignDNA)

def test_generate_design(plugin, site, rooms):
    resp = plugin.generate_design(site, rooms, 'ando')
    assert isinstance(resp, MIMOResponse)
    assert resp.design_dna is not None
    assert resp.massing is not None
    assert len(resp.materials) > 0
    assert resp.evaluation is not None

def test_different_architects(plugin, site, rooms):
    for arch in ['zumthor', 'gehry', 'kere', 'aravena', 'barragan', 'siza', 'hadid']:
        r = plugin.generate_design(site, rooms, arch)
        assert r.evaluation.total_score > 0

def test_compare_styles(plugin, site, rooms):
    comp = plugin.compare_styles(site, rooms, 'ando', 'zumthor')
    assert comp['style1']['score'] > 0
    assert comp['style2']['score'] > 0

def test_different_climates(plugin, site, rooms):
    for cl in ['hot', 'cold', 'temperate']:
        r = plugin.generate_design(site, rooms, 'ando', cl)
        assert len(r.materials) > 0

def test_empty_rooms(plugin, site):
    r = plugin.generate_design(site, [], 'ando')
    assert r.evaluation is not None

def test_no_architect(plugin, site, rooms):
    r = plugin.generate_design(site, rooms)
    assert r.design_dna.architect_influence == ''

def test_mimo_response_structure(plugin, site, rooms):
    r = plugin.generate_design(site, rooms, 'ando')
    assert isinstance(r.prompt, str)
    assert isinstance(r.design_dna.to_dict(), dict)

def test_large_program(plugin, site):
    big_rooms = [RoomRequirement(f'R{i}', ZoneType.LIVING, 10, 15, 3, 3, PrivacyLevel.PUBLIC, [], True, []) for i in range(20)]
    r = plugin.generate_design(site, big_rooms, 'kere')
    assert r.evaluation.total_score > 0
