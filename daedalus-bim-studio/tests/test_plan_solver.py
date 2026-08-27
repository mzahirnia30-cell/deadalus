"""DAEDALUS BIM Studio - Plan Solver V3 Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.plan_solver import PlanSolverV3, PlanConfig
from daedalus_bim.program import ProgramScheduler
from daedalus_bim.big.diagrams import BIGDiagramEngine
import pytest

@pytest.fixture
def site():
    return SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)])

@pytest.fixture
def engine():
    return BIGDiagramEngine()

@pytest.fixture
def levels():
    return [Level('B',-3000,0), Level('G',0,1), Level('F',3200,2)]

@pytest.fixture
def solver():
    return PlanSolverV3()

def test_import():
    assert True

def test_solve_floor_basic(solver):
    rooms = [RoomRequirement('L', ZoneType.LIVING, 12, 16, 3, 3, PrivacyLevel.PUBLIC, [], True, [])]
    env = Rect(0, 0, 20, 15)
    pls = solver.solve_floor(rooms, env, [])
    assert len(pls) == 1
    assert isinstance(pls[0].rect, Rect)

def test_solve_floor_no_overlap(solver):
    env = Rect(0, 0, 20, 15)
    rooms = [
        RoomRequirement('A', ZoneType.LIVING, 12, 16, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('B', ZoneType.DINING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
    ]
    pls = solver.solve_floor(rooms, env, [('A','B','strong')])
    assert len(pls) == 2
    if len(pls) == 2:
        assert not pls[0].rect.overlaps(pls[1].rect)

def test_courtyard_avoidance(solver):
    env = Rect(0, 0, 20, 15)
    court = [Rect(8, 5, 4, 4)]
    rooms = [RoomRequirement('L', ZoneType.LIVING, 10, 14, 3, 3, PrivacyLevel.PUBLIC, [], True, [])]
    pls = solver.solve_floor(rooms, env, [], courtyards=court)
    assert len(pls) == 1
    if pls:
        assert not pls[0].rect.overlaps(court[0])

def test_full_pipeline_carve(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    assert len(plan.rooms) >= 2
    assert len(plan.walls) > 0
    assert len(plan.floors) > 0

def test_doors_windows(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    assert len(plan.doors) >= 2
    assert len(plan.windows) >= 1

def test_grids(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    assert len(plan.grids) > 0

def test_levels(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    assert len(plan.levels) >= 1

def test_floorplan_type(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    assert isinstance(plan, FloorPlan)
    assert hasattr(plan, 'to_dict')

def test_no_overlaps(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    ov = sum(1 for i, r1 in enumerate(plan.rooms) for r2 in plan.rooms[i+1:] if r1.rect.overlaps(r2.rect))
    assert ov == 0, f"{ov} overlaps"

def test_stack_strategy(site, engine, levels):
    d2 = engine.generate_diagram('S', site, strategy='stack', floors=2, height=6.0)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d2.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d2.result)
    assert len(plan.rooms) >= 1

def test_loop_strategy(site, engine, levels):
    d3 = engine.generate_diagram('L', site, strategy='loop')
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d3.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d3.result)
    assert isinstance(plan, FloorPlan)

def test_plan_config():
    pc = PlanConfig()
    assert pc.grid_module == 1.0
    assert pc.door_width == 0.9

def test_empty_allocation(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    alloc = ProgramScheduler().allocate([], d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result)
    assert len(plan.rooms) == 0

def test_adjacency_scoring(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('A','B','strong')])
    assert len(plan.rooms) == 2

def test_wall_dedup(site, engine, levels):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, ['Dining']),
        RoomRequirement('Dining', ZoneType.DINING, 12, 16, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc = ProgramScheduler().allocate(rooms, d.result, levels)
    plan = PlanSolverV3().solve_allocation(alloc, d.result, adjacencies=[('Living','Dining','strong')])
    wall_starts = [(round(w.start.x,3), round(w.start.y,3), round(w.end.x,3), round(w.end.y,3), w.level) for w in plan.walls]
    assert len(wall_starts) == len(set(wall_starts))
