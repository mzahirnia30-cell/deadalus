"""DAEDALUS BIM Studio - Pritzker Engine Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.pritzker.principles import PritzkerPrinciple, DesignDNA, PrincipleScore, create_default_dna, get_architect_profile, merge_profiles
from daedalus_bim.pritzker.analyzer import PritzkerAnalyzer, SiteAnalysis, ProgramAnalysis
from daedalus_bim.pritzker.generator import PritzkerGenerator, MassingResult
from daedalus_bim.pritzker.evaluator import PritzkerEvaluator, EvaluationResult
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

def test_12_principles():
    assert len(PritzkerPrinciple) == 12

def test_default_dna():
    dna = create_default_dna('test')
    assert dna.name == 'test'
    assert len(dna.scores) == 12
    assert dna.total_score > 0
    assert dna.average_score > 0

def test_top_principles():
    dna = create_default_dna('test')
    top = dna.top_principles(3)
    assert len(top) == 3
    assert top[0].weighted_score >= top[1].weighted_score

def test_weak_principles():
    dna = create_default_dna('test')
    weak = dna.weak_principles(3)
    assert len(weak) == 3

def test_to_dict():
    dna = create_default_dna('test')
    d = dna.to_dict()
    assert 'total_score' in d and 'principles' in d

def test_describe():
    dna = create_default_dna('test')
    assert isinstance(dna.describe(), str)

def test_architect_profiles():
    p = get_architect_profile('ando')
    assert len(p) > 0
    assert len(get_architect_profile('zumthor')) > 0
    assert len(get_architect_profile('gehry')) > 0
    assert len(get_architect_profile('kere')) > 0

def test_merge_profiles():
    m = merge_profiles(get_architect_profile('ando'), get_architect_profile('zumthor'))
    assert len(m) > 0

def test_analyzer_site(site):
    sa = PritzkerAnalyzer().analyze_site(site)
    assert sa.area > 0
    assert sa.aspect_ratio > 1.0
    assert sa.orientation in ['south', 'east']

def test_analyzer_program(rooms):
    pa = PritzkerAnalyzer().analyze_program(rooms)
    assert pa.total_area > 0
    assert pa.room_count == 2

def test_generate_dna(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    assert isinstance(dna, DesignDNA)
    assert dna.architect_influence == 'ando'

def test_generator_massing(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    mr = PritzkerGenerator().generate_massing(dna, site)
    assert len(mr.volumes) > 0
    assert mr.strategy in ['carve', 'stack', 'split', 'loop']

def test_generator_materials(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    mats = PritzkerGenerator().suggest_materials(dna, 'hot')
    assert len(mats) > 0
    assert 'rammed earth' in mats

def test_evaluator(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    ev = PritzkerEvaluator().evaluate(dna)
    assert ev.total_score > 0
    assert ev.rating in ['Excellent', 'Good', 'Adequate', 'Needs improvement']
    assert len(ev.principle_scores) == 12

def test_compare_with_architect(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    comp = PritzkerEvaluator().compare_with_architect(dna, 'ando')
    assert 'similarity' in comp
    assert 0 < comp['similarity'] <= 1.0

def test_unknown_architect(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    comp = PritzkerEvaluator().compare_with_architect(dna, 'unknown')
    assert 'error' in comp

def test_principle_score_weighted():
    ps = PrincipleScore(PritzkerPrinciple.LIGHT_MASTERY, 0.9, 0.8)
    assert abs(ps.weighted_score - 0.72) < 0.01

def test_strategy_selection():
    gen = PritzkerGenerator()
    dna = create_default_dna('c')
    for s in dna.scores:
        if s.principle == PritzkerPrinciple.COURTYARD_VOID:
            s.score = 1.0
    assert gen._select_strategy(dna) == 'carve'

def test_no_architect(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa)
    assert dna.architect_influence == ''

def test_multiple_climates(site, rooms):
    sa = PritzkerAnalyzer().analyze_site(site)
    pa = PritzkerAnalyzer().analyze_program(rooms)
    dna = PritzkerAnalyzer().generate_design_dna(sa, pa, 'ando')
    for cl in ['hot', 'cold', 'temperate']:
        m = PritzkerGenerator().suggest_materials(dna, cl)
        assert len(m) > 0
