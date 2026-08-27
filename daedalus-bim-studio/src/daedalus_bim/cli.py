"""DAEDALUS BIM Studio - CLI"""
import sys
import json
from .models import *
from .solver.engine import ConstraintSolver
from .revit.connector import RevitConnector

def solve_villa():
    site = SiteBoundary([Point(0,15), Point(20,15), Point(25,0), Point(0,0)])
    setbacks = {"north": 3.0, "south": 3.0, "west": 1.5, "east": 1.5}
    levels = [Level("Basement",-4000,0), Level("Ground",0,1), Level("First",3200,2), Level("Roof",6400,3)]
    rooms = [
        RoomRequirement("Living",ZoneType.LIVING,20,24,4,4,PrivacyLevel.PUBLIC,[Orientation.SOUTH,Orientation.WEST],True,["Dining","Foyer"]),
        RoomRequirement("Dining",ZoneType.DINING,15,20,4,4,PrivacyLevel.PUBLIC,[Orientation.SOUTH],True,["Living","Kitchen"]),
        RoomRequirement("Kitchen",ZoneType.KITCHEN,12,18,3,4,PrivacyLevel.SEMI_PRIVATE,[Orientation.NORTH],True,["Dining"]),
        RoomRequirement("Foyer",ZoneType.FOYER,8,12,3,3,PrivacyLevel.PUBLIC,[Orientation.NORTH],True,["Living"]),
        RoomRequirement("Guest",ZoneType.LIVING,12,16,4,4,PrivacyLevel.PUBLIC,[Orientation.EAST],True,[]),
        RoomRequirement("Powder",ZoneType.BATHROOM,3,4,1.5,2,PrivacyLevel.PUBLIC,[],False,[]),
    ]
    solver = ConstraintSolver()
    solver.set_site(site, setbacks)
    solver.set_levels(levels)
    for r in rooms: solver.add_room(r)
    solver.add_adjacency("Living","Dining","strong")
    solver.add_adjacency("Living","Foyer","strong")
    solver.add_adjacency("Dining","Kitchen","strong")
    solver.add_adjacency("Living","Guest","weak")
    plan = solver.solve_full()
    adj = solver.check_adjacencies()
    print("=== DAEDALUS BIM Studio ===")
    print("Site area:", round(site.area,1), "m2")
    print("Buildable:", round(site.buildable_rect(setbacks).area,1), "m2")
    print("Rooms placed:", len(plan.rooms))
    print("Walls:", len(plan.walls))
    print("Floors:", len(plan.floors))
    print("Doors:", len(plan.doors))
    print("Windows:", len(plan.windows))
    print("Grids:", len(plan.grids))
    print("Adjacency score:", str(int(adj["score"]*100))+"% ("+str(adj["sat"])+"/"+str(adj["total"])+")")
    print("")
    print("--- Room placements ---")
    for pl in plan.rooms:
        r = pl.rect
        print("  "+pl.name+": ("+str(round(r.x,1))+","+str(round(r.y,1))+") "+str(round(r.width,1))+"x"+str(round(r.height,1))+"m = "+str(round(r.area,1))+"m2")
    return plan

def push_to_revit(plan):
    conn = RevitConnector()
    print("")
    print("Connecting to Revit...")
    r = conn.test()
    print("Test:", r)
    if "ERR" not in str(r):
        print("Pushing plan to Revit...")
        results = conn.push_plan(plan)
        for name, res in results:
            print("  "+name+":", res)
    else:
        print("Revit not connected.")

if __name__ == "__main__":
    plan = solve_villa()
    if "--push" in sys.argv:
        push_to_revit(plan)