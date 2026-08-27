"""DAEDALUS BIM Studio - Plan Solver v3"""
from __future__ import annotations
from dataclasses import dataclass, field
from .models import (Point, Rect, SiteBoundary, RoomRequirement, RoomPlacement, Wall, Floor, Door, Window, Level, Grid, FloorPlan, ZoneType, PrivacyLevel, Orientation)
from .big.diagrams import TransformedVolume
from .program import ProgramAllocation, FloorAllocation

@dataclass
class SolverConfig:
    grid_module: float = 1.0
    corridor_width: float = 1.5
    wall_thickness: float = 0.2
    door_width: float = 0.9
    window_width: float = 1.8
    window_height: float = 1.4
    sill_height: float = 0.9
    floor_height: float = 3.0

PlanConfig = SolverConfig

class PlanSolverV3:
    def __init__(self, config=None): self.config = config or SolverConfig()

    def _room_dims(self, req):
        g = self.config.grid_module
        w = max(req.min_width, req.target_area / req.min_height)
        h = max(req.min_height, req.target_area / req.min_width)
        return max(req.min_width, round(w/g)*g), max(req.min_height, round(h/g)*g)

    def _overlaps_any(self, x, y, w, h, placed):
        new = Rect(x, y, w, h)
        return any(new.overlaps(r) for r in placed.values())

    def _out_of_bounds(self, x, y, w, h, env):
        return x < env.x or y < env.y or x+w > env.x2 or y+h > env.y2

    def _min_dist(self, x1, y1, w1, h1, r2):
        dx = max(0, max(x1, r2.x) - min(x1+w1, r2.x2))
        dy = max(0, max(y1, r2.y) - min(y1+h1, r2.y2))
        return (dx**2 + dy**2)**0.5

    def _score(self, x, y, w, h, req, placed, env, adjacencies):
        if self._out_of_bounds(x,y,w,h,env): return -1000
        if self._overlaps_any(x,y,w,h,placed): return -1000
        s = 0.0
        for a_name, b_name, strength in adjacencies:
            neighbor = None
            if req.name == a_name: neighbor = b_name
            elif req.name == b_name: neighbor = a_name
            if neighbor and neighbor in placed:
                d = self._min_dist(x,y,w,h,placed[neighbor])
                if d==0: s += 50 if strength=="strong" else 20
                elif d<=1.5: s += 10
        for ori in req.preferred_orientation:
            if ori==Orientation.SOUTH and y==env.y: s+=30
            elif ori==Orientation.NORTH and y+h==env.y2: s+=30
            elif ori==Orientation.WEST and x==env.x: s+=30
            elif ori==Orientation.EAST and x+w==env.x2: s+=30
        if req.needs_window:
            if y==env.y or y+h==env.y2 or x==env.x or x+w==env.x2: s+=15
        cx=x+w/2; cy=y+h/2; cxx=(env.x+env.x2)/2; cyy=(env.y+env.y2)/2
        s -= ((cx-cxx)**2+(cy-cyy)**2)**0.5 * 2
        return s

    def _find_best(self, req, placed, env, adjacencies):
        w,h = self._room_dims(req)
        g = self.config.grid_module; wt = self.config.wall_thickness
        cands = []
        for rect in placed.values():
            cands.extend([(rect.x2+wt,rect.y),(rect.x-w-wt,rect.y),(rect.x,rect.y2+wt),(rect.x,rect.y-h-wt)])
        x=env.x
        while x+w <= env.x2+0.1:
            y=env.y
            while y+h <= env.y2+0.1: cands.append((x,y)); y+=g
            x+=g
        best=None; bs=-10000
        for cx,cy in cands:
            cx=round(cx/g)*g; cy=round(cy/g)*g
            sc = self._score(cx,cy,w,h,req,placed,env,adjacencies)
            if sc > bs: bs=sc; best=(cx,cy,w,h)
        return best

    def _avoid_courtyards(self, x, y, w, h, courtyards):
        r = Rect(x, y, w, h)
        return not any(r.overlaps(c) for c in courtyards)

    def solve_floor(self, rooms, env, adjacencies, courtyards=None):
        courtyards = courtyards or []
        sorted_r = sorted(rooms, key=lambda r: -r.target_area)
        placed={}; pls=[]
        for req in sorted_r:
            best = self._find_best(req, placed, env, adjacencies)
            if best:
                x,y,w,h = best
                if self._avoid_courtyards(x,y,w,h,courtyards):
                    placed[req.name] = Rect(x,y,w,h)
                    pls.append(RoomPlacement(requirement=req, rect=placed[req.name], floor=0))
        return pls

    def solve_allocation(self, allocation, diagram, adjacencies=None):
        adjacencies = adjacencies or []
        all_rooms=[]; all_walls=[]; all_floors=[]; all_doors=[]; all_windows=[]; all_grids=[]
        for fa in allocation.floors:
            if not fa.rooms: continue
            env = Rect(0,0, max(v.width for v in diagram.volumes) if diagram.volumes else 20,
                       max(v.depth for v in diagram.volumes) if diagram.volumes else 15)
            courtyards = diagram.courtyards if diagram else []
            placements = self.solve_floor(fa.rooms, env, adjacencies, courtyards)
            for p in placements:
                p.floor = fa.floor_index; all_rooms.append(p)
            seen = set()
            for p in placements:
                r=p.rect; lv=p.floor
                edges=[(Point(r.x,r.y),Point(r.x2,r.y)),(Point(r.x2,r.y),Point(r.x2,r.y2)),(Point(r.x,r.y2),Point(r.x2,r.y2)),(Point(r.x,r.y),Point(r.x,r.y2))]
                for s,e in edges:
                    k=(round(min(s.x,e.x),3),round(min(s.y,e.y),3),round(max(s.x,e.x),3),round(max(s.y,e.y),3),lv)
                    if k not in seen:
                        seen.add(k)
                        all_walls.append(Wall(start=s,end=e,height=self.config.floor_height,thickness=self.config.wall_thickness,level=lv))
            if placements:
                xs=[p.rect.x for p in placements]; ys=[p.rect.y for p in placements]
                xe=[p.rect.x2 for p in placements]; ye=[p.rect.y2 for p in placements]
                all_floors.append(Floor(boundary=[Point(min(xs),min(ys)),Point(max(xe),min(ys)),Point(max(xe),max(ye)),Point(min(xs),max(ye))],level=fa.floor_index))
            for p in placements:
                all_doors.append(Door(position=Point(p.rect.x+p.rect.width/2,p.rect.y),width=self.config.door_width,height=2.1,family="KAKTUS-DOOR-STAIR-1000x2100",level=p.floor))
                if p.requirement.needs_window:
                    all_windows.append(Window(position=Point(p.rect.x+p.rect.width/2,p.rect.y),width=self.config.window_width,height=self.config.window_height,sill_height=self.config.sill_height,family="KAKTUS-WIN-1800x1400",level=p.floor))
        if all_rooms:
            xs=sorted(set(round(r.rect.x,3) for r in all_rooms)|set(round(r.rect.x2,3) for r in all_rooms))
            ys=sorted(set(round(r.rect.y,3) for r in all_rooms)|set(round(r.rect.y2,3) for r in all_rooms))
            ym=min(ys)-2; yx=max(ys)+2
            for i,x in enumerate(xs): all_grids.append(Grid(name=chr(65+i) if i<26 else "G"+str(i),start=Point(x,ym),end=Point(x,yx)))
            xm=min(xs)-2; xx=max(xs)+2
            for i,y in enumerate(ys): all_grids.append(Grid(name=str(i+1),start=Point(xm,y),end=Point(xx,y)))
        levels = [Level(fa.floor_name, fa.elevation, fa.floor_index) for fa in allocation.floors]
        return FloorPlan(site=SiteBoundary([Point(0,0),Point(30,0),Point(30,20),Point(0,20)]),levels=levels,rooms=all_rooms,walls=all_walls,floors=all_floors,doors=all_doors,windows=all_windows,grids=all_grids)