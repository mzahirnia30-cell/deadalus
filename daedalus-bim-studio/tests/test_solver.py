"""DAEDALUS BIM Studio - Comprehensive Solver Test Suite (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.solver.engine import ConstraintSolver
import pytest

def site10():
    return SiteBoundary([Point(0,10), Point(10,10), Point(10,0), Point(0,0)])

def site20():
    return SiteBoundary([Point(0,20), Point(20,20), Point(20,0), Point(0,0)])

def sb():
    return {'n':1,'s':1,'w':1,'e':1}

# --- Edge Cases ---
def test_empty_site_raises():
    with pytest.raises(ValueError):
        ConstraintSolver().solve()

def test_zero_area_room_placed():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('T', ZoneType.BATHROOM, 0.1, 0.1, 0.1, 0.1, PrivacyLevel.PUBLIC, [], False, []))
    assert len(s.solve()) >= 1

def test_oversized_room_skipped():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('H', ZoneType.LIVING, 100, 100, 10, 10, PrivacyLevel.PUBLIC, [], True, []))
    assert len(s.solve()) == 0

def test_many_tiny_rooms_fit():
    s = ConstraintSolver()
    s.set_site(site20(), sb()); s.set_levels([Level('G',0,1)])
    for i in range(10):
        s.add_room(RoomRequirement(f'R{i}', ZoneType.BATHROOM, 2, 3, 1.5, 1.5, PrivacyLevel.PUBLIC, [], False, []))
    assert len(s.solve()) == 10

def test_rect_overlap():
    r1 = Rect(0,0,4,4); r2 = Rect(3,3,4,4); r3 = Rect(5,5,2,2)
    assert r1.overlaps(r2)
    assert not r1.overlaps(r3)

def test_site_area_square():
    a = SiteBoundary([Point(0,0), Point(10,0), Point(10,10), Point(0,10)]).area
    assert abs(a - 100) < 0.1

def test_site_area_trapezoid():
    a = SiteBoundary([Point(0,0), Point(25,0), Point(20,15), Point(0,15)]).area
    assert 300 < a < 400

def test_buildable_rect():
    b = SiteBoundary([Point(0,0), Point(20,0), Point(20,15), Point(0,15)]).buildable_rect(
        {'north':2, 'south':3, 'west':1, 'east':1})
    assert b.width == 18.0
    assert b.height == 10.0

# --- Adjacency ---
def test_strong_adjacency_100():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_adjacency('A', 'B', 'strong')
    s.solve_full(); adj = s.check_adjacencies()
    assert adj['score'] >= 1.0, f"Score: {adj['score']}"

def test_chain_adjacency():
    s = ConstraintSolver()
    s.set_site(site20(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('D', ZoneType.DINING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('K', ZoneType.KITCHEN, 8, 12, 3, 3, PrivacyLevel.SEMI_PRIVATE, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.BEDROOM, 8, 12, 3, 3, PrivacyLevel.PRIVATE, [], True, []))
    s.add_adjacency('L', 'D', 'strong'); s.add_adjacency('D', 'K', 'strong')
    plan = s.solve_full(); adj = s.check_adjacencies()
    assert adj['score'] >= 0.5, f"Score: {adj['score']}"
    assert len(plan.rooms) == 4

def test_no_adjacency():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.solve_full(); adj = s.check_adjacencies()
    assert adj['total'] == 0

# --- Generation ---
def test_wall_dedup():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_adjacency('A', 'B', 'strong')
    plan = s.solve_full()
    assert len(plan.walls) > 0
    assert len(plan.walls) <= 12, f"Too many walls: {len(plan.walls)}"

def test_floor_boundary():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = s.solve_full()
    assert len(plan.floors) >= 1
    assert len(plan.floors[0].boundary) == 4

def test_doors_kaktus():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.BATHROOM, 4, 6, 2, 2, PrivacyLevel.PUBLIC, [], False, []))
    plan = s.solve_full()
    assert len(plan.doors) == 2
    assert plan.doors[0].width == 0.9
    assert 'KAKTUS' in plan.doors[0].family

def test_windows_needs_window():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('L', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.BATHROOM, 4, 6, 2, 2, PrivacyLevel.PUBLIC, [], False, []))
    plan = s.solve_full()
    assert len(plan.windows) == 1

def test_grid_unique():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = s.solve_full()
    names = [g.name for g in plan.grids]
    assert len(plan.grids) > 0
    assert len(names) == len(set(names))

# --- Multi-level ---
def test_multi_floor():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,0), Level('F',3200,1)])
    s.add_room(RoomRequirement('L', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    s.add_room(RoomRequirement('B', ZoneType.BEDROOM, 8, 12, 3, 3, PrivacyLevel.PRIVATE, [], True, []))
    assert len(s.solve_full().floors) >= 1

# --- Min dist ---
def test_min_distance():
    s = ConstraintSolver()
    assert s._min_dist(0,0,4,4, Rect(4,0,3,3)) == 0  # touching
    assert s._min_dist(0,0,2,2, Rect(5,0,2,2)) > 0   # separated
    assert s._min_dist(0,0,4,4, Rect(2,2,4,4)) == 0   # overlapping

# --- Overlap ---
def test_overlap_detection():
    s = ConstraintSolver()
    assert s._overlaps_any(0,0,4,4, {'A': Rect(2,2,4,4)})
    assert not s._overlaps_any(0,0,2,2, {'A': Rect(5,5,2,2)})

# --- OOB ---
def test_out_of_bounds():
    s = ConstraintSolver()
    e = Rect(0,0,10,10)
    assert not s._out_of_bounds(1,1,3,3,e)
    assert s._out_of_bounds(-1,1,3,3,e)
    assert s._out_of_bounds(8,1,3,3,e)

# --- FloorPlan serialization ---
def test_floorplan_to_dict():
    s = ConstraintSolver()
    s.set_site(site10(), sb()); s.set_levels([Level('G',0,1)])
    s.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = s.solve_full()
    d = plan.to_dict()
    assert 'rooms' in d and 'walls' in d and 'floors' in d
    assert isinstance(d, dict)
