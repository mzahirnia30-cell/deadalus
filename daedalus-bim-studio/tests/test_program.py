"""DAEDALUS BIM Studio - Program Scheduler Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.program import ProgramScheduler, ProgramAllocation, FloorAllocation
from daedalus_bim.big.diagrams import BIGDiagramEngine, TransformedVolume
import pytest

@pytest.fixture
def site():
    return SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)])

@pytest.fixture
def engine():
    return BIGDiagramEngine()

@pytest.fixture
def levels():
    return [Level('Basement',-3000,0), Level('Ground',0,1), Level('First',3200,2)]

@pytest.fixture
def sched():
    return ProgramScheduler()

def test_import():
    assert True

def test_allocate_with_carve(site, engine, levels, sched):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 20, 24, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 18, 22, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Mechanical', ZoneType.MECHANICAL, 8, 10, 3, 3, PrivacyLevel.SERVICE, [], False, []),
    ]
    alloc = sched.allocate(rooms, d.result, levels)
    assert alloc.num_placed == 3, f"Placed: {alloc.num_placed}"
    assert alloc.num_floors == 3

def test_public_on_ground(site, engine, levels, sched):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 20, 24, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 18, 22, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Mechanical', ZoneType.MECHANICAL, 8, 10, 3, 3, PrivacyLevel.SERVICE, [], False, []),
    ]
    alloc = sched.allocate(rooms, d.result, levels)
    gf_names = [r.name for r in alloc.rooms_on_floor(1)]
    assert 'Living' in gf_names

def test_private_placed(site, engine, levels, sched):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 20, 24, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 18, 22, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Mechanical', ZoneType.MECHANICAL, 8, 10, 3, 3, PrivacyLevel.SERVICE, [], False, []),
    ]
    alloc = sched.allocate(rooms, d.result, levels)
    all_names = [r.name for f in alloc.floors for r in f.rooms]
    assert 'Master' in all_names

def test_master_upper(site, engine, levels, sched):
    d2 = engine.generate_diagram('T2', site, strategy='stack', floors=3, height=9.0)
    rooms2 = [RoomRequirement('Master', ZoneType.BEDROOM, 18, 22, 4, 4, PrivacyLevel.PRIVATE, [], True, [])]
    alloc2 = sched.allocate(rooms2, d2.result, levels + [Level('Roof',6400,3)])
    master_floor = None
    for f in alloc2.floors:
        for r in f.rooms:
            if r.name == 'Master':
                master_floor = f.floor_index
    assert master_floor is not None and master_floor >= 1

def test_unplaced_when_too_small(sched, levels):
    tiny_site = SiteBoundary([Point(0,0), Point(3,0), Point(3,3), Point(0,3)])
    engine = BIGDiagramEngine()
    d3 = engine.generate_diagram('Tiny', tiny_site, strategy='carve', height=3.0)
    big_room = [RoomRequirement('Huge', ZoneType.LIVING, 100, 120, 10, 10, PrivacyLevel.PUBLIC, [], True, [])]
    alloc3 = sched.allocate(big_room, d3.result, levels)
    assert len(alloc3.unplaced) >= 1

def test_floor_allocation_utilization():
    fa = FloorAllocation(floor_index=0, floor_name='G', elevation=0, available_area=100, used_area=40)
    assert abs(fa.utilization - 0.4) < 0.01
    assert abs(fa.remaining_area - 60) < 0.01

def test_program_allocation_to_dict(site, engine, levels, sched):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 20, 24, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 18, 22, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Mechanical', ZoneType.MECHANICAL, 8, 10, 3, 3, PrivacyLevel.SERVICE, [], False, []),
    ]
    alloc = sched.allocate(rooms, d.result, levels)
    dd = alloc.to_dict()
    assert 'floors' in dd
    assert 'placed' in dd
    assert 'utilization' in dd

def test_courtyard_area_deduction(site, engine, levels, sched):
    d4 = engine.generate_diagram('C', site, strategy='carve', courtyard_ratio=0.4)
    rooms4 = [RoomRequirement('L', ZoneType.LIVING, 10, 15, 3, 3, PrivacyLevel.PUBLIC, [], True, [])]
    alloc4 = sched.allocate(rooms4, d4.result, levels)
    assert alloc4.total_area < 300, f"Area: {alloc4.total_area}"

def test_allocate_simple(sched):
    rooms5 = [
        RoomRequirement('L', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('B', ZoneType.BEDROOM, 12, 15, 3, 3, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc5 = sched.allocate_simple(rooms5, num_floors=2)
    assert alloc5.num_placed == 2
    assert alloc5.num_floors == 2

def test_all_privacy_levels(site, engine, levels, sched):
    rooms6 = [
        RoomRequirement('Living', ZoneType.LIVING, 10, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Kitchen', ZoneType.KITCHEN, 8, 10, 3, 3, PrivacyLevel.SEMI_PRIVATE, [], True, []),
        RoomRequirement('Bedroom', ZoneType.BEDROOM, 10, 12, 3, 3, PrivacyLevel.PRIVATE, [], True, []),
        RoomRequirement('Storage', ZoneType.STORAGE, 4, 6, 2, 2, PrivacyLevel.SERVICE, [], False, []),
    ]
    d5 = engine.generate_diagram('All', site, strategy='carve', height=7.2)
    alloc6 = sched.allocate(rooms6, d5.result, levels)
    assert alloc6.num_placed == 4, f"Placed: {alloc6.num_placed}"

def test_adjacent_floor_fallback(site, engine, sched):
    rooms7 = [RoomRequirement(f'R{i}', ZoneType.LIVING, 10, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []) for i in range(10)]
    d6 = engine.generate_diagram('Big', site, strategy='carve', height=10.0)
    levels4 = [Level('B',-3000,0), Level('G',0,1), Level('F',3200,2), Level('R',6400,3)]
    alloc7 = sched.allocate(rooms7, d6.result, levels4)
    assert alloc7.num_placed >= 5, f"Placed: {alloc7.num_placed}"

def test_empty_rooms(site, engine, levels, sched):
    d = engine.generate_diagram('T', site, strategy='carve', height=7.2)
    alloc8 = sched.allocate([], d.result, levels)
    assert alloc8.num_placed == 0

def test_floor_allocation_zero_area():
    fa2 = FloorAllocation(floor_index=0, floor_name='X', elevation=0, available_area=0, used_area=0)
    assert fa2.utilization == 0.0
    assert fa2.remaining_area == 0.0

def test_stack_diagram(site, engine, levels, sched):
    d7 = engine.generate_diagram('Stack', site, strategy='stack', floors=3, height=9.0)
    rooms8 = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc9 = sched.allocate(rooms8, d7.result, levels + [Level('R',6400,3)])
    assert alloc9.num_placed == 2

def test_loop_diagram(site, engine, levels, sched):
    d8 = engine.generate_diagram('Loop', site, strategy='loop')
    rooms8 = [
        RoomRequirement('Living', ZoneType.LIVING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Master', ZoneType.BEDROOM, 15, 20, 4, 4, PrivacyLevel.PRIVATE, [], True, []),
    ]
    alloc10 = sched.allocate(rooms8, d8.result, levels)
    assert alloc10.num_placed >= 1
