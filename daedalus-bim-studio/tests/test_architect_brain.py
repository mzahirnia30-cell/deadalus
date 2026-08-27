"""DAEDALUS ArchitectBrain Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
import pytest
from daedalus_bim.models import SiteBoundary, Point, RoomRequirement, ZoneType, PrivacyLevel, Level, Rect
from daedalus_bim.revit.reasoning import ArchitectBrain, SiteAnalysis, DesignDecision, EvaluationResult, DesignIteration, DesignPhase

@pytest.fixture
def trapezoidal_site():
    return SiteBoundary([Point(0,0), Point(18,0), Point(15,14), Point(0,14)])

@pytest.fixture
def rectangular_site():
    return SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)])

@pytest.fixture
def small_site():
    return SiteBoundary([Point(0,0), Point(10,0), Point(10,8), Point(0,8)])

@pytest.fixture
def villa_rooms():
    return [
        RoomRequirement('Living', ZoneType.LIVING, 20, 25, 4, 5, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Dining', ZoneType.DINING, 12, 15, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Kitchen', ZoneType.KITCHEN, 10, 12, 3, 4, PrivacyLevel.SEMI_PRIVATE, [], True, ['Dining']),
        RoomRequirement('Master', ZoneType.BEDROOM, 16, 20, 4, 5, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Bed2', ZoneType.BEDROOM, 12, 14, 3, 4, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Bath', ZoneType.BATHROOM, 5, 6, 2, 3, PrivacyLevel.PRIVATE, [], False, []),
    ]

@pytest.fixture
def brain():
    return ArchitectBrain()

# T1: Brain initializes correctly
def test_brain_init(brain):
    assert brain.iteration == 0
    assert brain.max_iterations == 5
    assert brain.history == []
    d = brain.to_dict()
    assert d['iteration'] == 0
    assert d['max_iterations'] == 5

# T2: Perceive - landscape site
def test_perceive_landscape(brain, rectangular_site, villa_rooms):
    analysis = brain.perceive(rectangular_site, villa_rooms)
    assert analysis.orientation == 'landscape'
    assert analysis.width > analysis.depth
    assert analysis.area > 0
    assert analysis.buildable is not None
    assert 'south' in analysis.sun_exposure

# T3: Perceive - portrait site
def test_perceive_portrait(brain, villa_rooms):
    site = SiteBoundary([Point(0,0), Point(8,0), Point(8,20), Point(0,20)])
    analysis = brain.perceive(site, villa_rooms)
    assert analysis.orientation == 'portrait'
    assert analysis.depth > analysis.width

# T4: Perceive - identifies opportunities
def test_perceive_opportunities(brain, rectangular_site):
    rooms_with_pool = [
        RoomRequirement('Pool', ZoneType.POOL, 30, 40, 5, 8, PrivacyLevel.PRIVATE, [], False, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 16, 20, 4, 5, PrivacyLevel.PRIVATE, [], True, []),
    ]
    analysis = brain.perceive(rectangular_site, rooms_with_pool)
    assert 'water_feature' in analysis.opportunities
    assert 'private_terrace' in analysis.opportunities

# T5: Perceive - identifies constraints
def test_perceive_constraints(brain, small_site, villa_rooms):
    analysis = brain.perceive(small_site, villa_rooms)
    assert 'small_site' in analysis.constraints

# T6: Think - generates decisions
def test_think_decisions(brain, rectangular_site, villa_rooms):
    analysis = brain.perceive(rectangular_site, villa_rooms)
    decisions = brain.think(analysis, villa_rooms)
    assert len(decisions) >= 3
    actions = [d.action for d in decisions]
    assert 'select_strategy' in actions
    assert 'zone_layout' in actions
    assert 'light_strategy' in actions

# T7: Think - lateral zoning for landscape
def test_think_lateral(brain, rectangular_site, villa_rooms):
    analysis = brain.perceive(rectangular_site, villa_rooms)
    decisions = brain.think(analysis, villa_rooms)
    zone = next(d for d in decisions if d.action == 'zone_layout')
    assert zone.parameters['public_zone'] == 'south'

# T8: Think - vertical zoning for portrait
def test_think_vertical(brain, villa_rooms):
    site = SiteBoundary([Point(0,0), Point(8,0), Point(8,20), Point(0,20)])
    analysis = brain.perceive(site, villa_rooms)
    decisions = brain.think(analysis, villa_rooms)
    zone = next(d for d in decisions if d.action == 'zone_layout')
    assert zone.parameters['public_zone'] == 'ground'

# T9: Act - generates FloorPlan
def test_act(brain, rectangular_site, villa_rooms):
    analysis = brain.perceive(rectangular_site, villa_rooms)
    decisions = brain.think(analysis, villa_rooms)
    plan = brain.act(rectangular_site, villa_rooms, decisions)
    assert plan is not None
    assert len(plan.rooms) > 0
    assert len(plan.walls) > 0
    assert len(plan.floors) == 2
    assert len(plan.grids) > 0

# T10: Observe - evaluates plan
def test_observe(brain, rectangular_site, villa_rooms):
    analysis = brain.perceive(rectangular_site, villa_rooms)
    decisions = brain.think(analysis, villa_rooms)
    plan = brain.act(rectangular_site, villa_rooms, decisions)
    result = brain.observe(plan, villa_rooms, rectangular_site)
    assert isinstance(result, EvaluationResult)
    assert 0 <= result.score <= 1
    assert isinstance(result.passed, bool)
    assert isinstance(result.issues, list)
    assert isinstance(result.metrics, dict)

# T11: Design - full loop
def test_design_full_loop(brain, rectangular_site, villa_rooms):
    plan = brain.design(rectangular_site, villa_rooms, climate='hot_dry', cultural_context='iranian')
    assert plan is not None
    assert len(plan.rooms) > 0
    assert brain.iteration >= 1
    assert len(brain.history) >= 1

# T12: Design - history recorded
def test_design_history(brain, rectangular_site, villa_rooms):
    brain.design(rectangular_site, villa_rooms)
    assert len(brain.history) > 0
    for iteration in brain.history:
        assert isinstance(iteration, DesignIteration)
        assert iteration.result is not None
        assert iteration.evaluation is not None

# T13: Design - different climate
def test_design_temperate(brain, rectangular_site, villa_rooms):
    plan = brain.design(rectangular_site, villa_rooms, climate='temperate')
    assert plan is not None
    assert len(plan.rooms) > 0

# T14: Room placement respects setbacks
def test_setbacks(brain, rectangular_site, villa_rooms):
    plan = brain.design(rectangular_site, villa_rooms, cultural_context='iranian')
    xs = [p.x for p in rectangular_site.vertices]
    ys = [p.y for p in rectangular_site.vertices]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    for r in plan.rooms:
        assert r.rect.x >= min_x + 1.0
        assert r.rect.x2 <= max_x - 1.0
        assert r.rect.y >= min_y + 1.0
        assert r.rect.y2 <= max_y - 1.0

# T15: Walls are deduplicated
def test_wall_dedup(brain, rectangular_site, villa_rooms):
    plan = brain.design(rectangular_site, villa_rooms)
    wall_keys = set()
    for w in plan.walls:
        k = (round(min(w.start.x,w.end.x),2), round(min(w.start.y,w.end.y),2),
             round(max(w.start.x,w.end.x),2), round(max(w.start.y,w.end.y),2))
        assert k not in wall_keys, f'Duplicate wall: {k}'
        wall_keys.add(k)

# T16: to_dict serialization
def test_to_dict(brain, rectangular_site, villa_rooms):
    brain.design(rectangular_site, villa_rooms)
    d = brain.to_dict()
    assert 'iteration' in d
    assert 'max_iterations' in d
    assert 'history_length' in d
    assert 'last_evaluation' in d
    assert d['last_evaluation']['score'] >= 0

# T17: Small site handles gracefully
def test_small_site(brain, small_site):
    rooms = [
        RoomRequirement('Room', ZoneType.LIVING, 10, 12, 3, 4, PrivacyLevel.PUBLIC, [], True, []),
    ]
    plan = brain.design(small_site, rooms)
    assert plan is not None

# T18: Empty rooms list
def test_empty_rooms(brain, rectangular_site):
    plan = brain.design(rectangular_site, [])
    assert plan is not None
    assert len(plan.rooms) == 0
