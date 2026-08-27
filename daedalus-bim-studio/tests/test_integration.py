"""DAEDALUS BIM Studio - Integration Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.solver.engine import ConstraintSolver
from daedalus_bim.revit.connector import RevitConnector
import pytest


def test_full_villa_pipeline():
    """I1: Full villa pipeline (6 rooms)."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    setbacks = {'north':3,'south':3,'west':1.5,'east':1.5}
    levels = [Level('Basement',-4000,0), Level('Ground',0,1), Level('First',3200,2), Level('Roof',6400,3)]
    rooms = [
        RoomRequirement('Living', ZoneType.LIVING, 20, 24, 4, 4, PrivacyLevel.PUBLIC, [Orientation.SOUTH], True, ['Dining','Foyer']),
        RoomRequirement('Dining', ZoneType.DINING, 15, 20, 4, 4, PrivacyLevel.PUBLIC, [Orientation.SOUTH], True, ['Living','Kitchen']),
        RoomRequirement('Kitchen', ZoneType.KITCHEN, 12, 18, 3, 4, PrivacyLevel.SEMI_PRIVATE, [Orientation.NORTH], True, ['Dining']),
        RoomRequirement('Foyer', ZoneType.FOYER, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, ['Living']),
        RoomRequirement('Guest', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []),
        RoomRequirement('Powder', ZoneType.BATHROOM, 3, 4, 1.5, 2, PrivacyLevel.PUBLIC, [], False, []),
    ]
    solver = ConstraintSolver()
    solver.set_site(site, setbacks); solver.set_levels(levels)
    for r in rooms:
        solver.add_room(r)
    solver.add_adjacency('Living','Dining','strong')
    solver.add_adjacency('Living','Foyer','strong')
    solver.add_adjacency('Dining','Kitchen','strong')
    solver.add_adjacency('Living','Guest','weak')
    plan = solver.solve_full()
    adj = solver.check_adjacencies()
    assert len(plan.rooms) >= 5, f"Rooms: {len(plan.rooms)}"
    assert len(plan.walls) > 0
    assert len(plan.floors) > 0
    assert len(plan.doors) >= 5, f"Doors: {len(plan.doors)}"
    assert len(plan.windows) >= 4, f"Windows: {len(plan.windows)}"
    assert len(plan.grids) > 0
    assert adj['score'] > 0, f"Adj: {adj['score']}"


def test_revit_connector():
    """I2: Revit connector."""
    conn = RevitConnector('127.0.0.1', 8080)
    assert conn.host == '127.0.0.1'
    assert conn.port == 8080


def test_wall_coordinates():
    """I3: Wall coordinates valid."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    w = plan.walls[0]
    assert isinstance(w.start, Point)
    assert isinstance(w.end, Point)
    assert w.height > 0
    assert w.thickness > 0


def test_floor_boundary():
    """I4: Floor boundary."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    f = plan.floors[0]
    assert len(f.boundary) == 4
    assert all(isinstance(p, Point) for p in f.boundary)


def test_door_params():
    """I5: Door params."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    d = plan.doors[0]
    assert d.level >= 0
    assert d.width > 0
    assert d.height > 0


def test_window_params():
    """I6: Window params."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    w = plan.windows[0]
    assert w.sill_height > 0
    assert w.width > 0
    assert w.height > 0


def test_grid_coverage():
    """I7: Grid coverage."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    assert len(plan.grids) >= 4
    assert all(len(g.name) > 0 for g in plan.grids)


def test_site_area():
    """I8: Site area."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    assert plan.site.area > 0
    assert 300 < plan.site.area < 500


def test_floorplan_type():
    """I9: FloorPlan type."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('L', ZoneType.LIVING, 12, 16, 4, 4, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    assert isinstance(plan, FloorPlan)
    assert hasattr(plan, 'to_dict')
    d = plan.to_dict()
    assert 'rooms' in d and 'walls' in d


def test_no_overlap():
    """I10: No overlap."""
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    solver = ConstraintSolver()
    solver.set_site(site, {'north':3,'south':3,'west':1.5,'east':1.5})
    solver.set_levels([Level('G',0,1)])
    solver.add_room(RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    solver.add_room(RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, []))
    plan = solver.solve_full()
    ov = sum(1 for i, r1 in enumerate(plan.rooms)
             for r2 in plan.rooms[i+1:]
             if r1.rect.overlaps(r2.rect))
    assert ov == 0, f"{ov} overlaps"
