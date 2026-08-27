"""DAEDALUS BIM Studio - Constraint Solver Engine v2"""
from __future__ import annotations
from dataclasses import dataclass, field
from ..models import (Point, Rect, SiteBoundary, RoomRequirement, RoomPlacement, Wall, Floor, Door, Window, Level, Grid, FloorPlan, ZoneType, PrivacyLevel, Orientation)

@dataclass
class SolverConfig:
    grid_module: float = 1.0
    corridor_width: float = 1.5
    wall_thickness: float = 0.2
    max_iterations: int = 10000

@dataclass
class AdjacencyConstraint:
    room_a: str
    room_b: str
    strength: str
    shared_wall: bool = True

@dataclass
class PlacementCandidate:
    x: float
    y: float
    width: float
    height: float
    score: float

class ConstraintSolver:
    def __init__(self, config=None):
        self.config = config or SolverConfig()
        self.rooms = []
        self.adjacencies = []
        self.site = None
        self.setbacks = {}
        self.levels = []
        self.placements = []

    def set_site(self, site, setbacks):
        self.site = site
        self.setbacks = setbacks

    def set_levels(self, levels): self.levels = levels

    def add_room(self, room): self.rooms.append(room)

    def add_adjacency(self, a, b, strength="strong"):
        self.adjacencies.append(AdjacencyConstraint(a, b, strength))

    def _room_dims(self, req):
        w = max(req.min_width, req.target_area / req.min_height)
        h = max(req.min_height, req.target_area / req.min_width)
        g = self.config.grid_module
        return max(req.min_width, round(w/g)*g), max(req.min_height, round(h/g)*g)

    def _overlaps_any(self, x, y, w, h, placed):
        new = Rect(x, y, w, h)
        for name, rect in placed.items():
            if new.overlaps(rect): return True
        return False

    def _out_of_bounds(self, x, y, w, h, env):
        return x < env.x or y < env.y or x+w > env.x2 or y+h > env.y2

    def _min_dist(self, x1, y1, w1, h1, r2):
        dx = max(0, max(x1, r2.x) - min(x1+w1, r2.x2))
        dy = max(0, max(y1, r2.y) - min(y1+h1, r2.y2))
        return (dx**2 + dy**2)**0.5

    def _score(self, x, y, w, h, req, placed, env):
        if self._out_of_bounds(x,y,w,h,env): return -1000
        if self._overlaps_any(x,y,w,h,placed): return -1000
        s = 0.0
        for adj in self.adjacencies:
            if adj.room_a==req.name and adj.room_b in placed:
                d = self._min_dist(x,y,w,h,placed[adj.room_b])
                if d==0: s += 50 if adj.strength=="strong" else 20
                elif d<=1.5: s += 10
            elif adj.room_b==req.name and adj.room_a in placed:
                d = self._min_dist(x,y,w,h,placed[adj.room_a])
                if d==0: s += 50 if adj.strength=="strong" else 20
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

    def _find_best(self, req, placed, env):
        w,h = self._room_dims(req)
        g = self.config.grid_module
        wt = self.config.wall_thickness
        cands = []
        for name, rect in placed.items():
            cands.append((rect.x2+wt, rect.y))
            cands.append((rect.x-w-wt, rect.y))
            cands.append((rect.x, rect.y2+wt))
            cands.append((rect.x, rect.y-h-wt))
        x=env.x
        while x+w <= env.x2+0.1:
            y=env.y
            while y+h <= env.y2+0.1:
                cands.append((x,y))
                y+=g
            x+=g
        best=None; bs=-10000
        for cx,cy in cands:
            cx=round(cx/g)*g; cy=round(cy/g)*g
            sc = self._score(cx,cy,w,h,req,placed,env)
            if sc > bs: bs=sc; best=PlacementCandidate(cx,cy,w,h,sc)
        return best

    def solve(self, floor=0):
        if not self.site: raise ValueError("Site not set")
        env = self.site.buildable_rect(self.setbacks)
        def sk(r):
            ac = sum(1 for a in self.adjacencies if a.room_a==r.name or a.room_b==r.name)
            ps = {"public":3,"semi":2,"private":1,"service":0}.get(r.privacy.value,0)
            return (-r.target_area, -ac, -ps)
        sorted_r = sorted(self.rooms, key=sk)
        placed={}; pls=[]
        for req in sorted_r:
            c = self._find_best(req, placed, env)
            if c:
                placed[req.name] = Rect(c.x,c.y,c.width,c.height)
                pls.append(RoomPlacement(requirement=req, rect=placed[req.name], floor=floor))
        self.placements = pls
        return pls

    def check_adjacencies(self):
        res=[]
        for adj in self.adjacencies:
            ra = next((p for p in self.placements if p.name==adj.room_a), None)
            rb = next((p for p in self.placements if p.name==adj.room_b), None)
            if ra and rb:
                d = self._min_dist(ra.rect.x,ra.rect.y,ra.rect.width,ra.rect.height,rb.rect)
                res.append({"r":adj.room_a+"<->"+adj.room_b,"req":adj.strength,"ok":d==0})
        sat = sum(1 for r in res if r["ok"])
        return {"total":len(res),"sat":sat,"score":sat/max(len(res),1),"det":res}

    def generate_walls(self):
        walls=[]; seen=set()
        for p in self.placements:
            r=p.rect; lv=p.floor
            edges=[(Point(r.x,r.y),Point(r.x2,r.y)),(Point(r.x2,r.y),Point(r.x2,r.y2)),
                   (Point(r.x,r.y2),Point(r.x2,r.y2)),(Point(r.x,r.y),Point(r.x,r.y2))]
            for s,e in edges:
                k=(round(min(s.x,e.x),3),round(min(s.y,e.y),3),
                   round(max(s.x,e.x),3),round(max(s.y,e.y),3),lv)
                if k not in seen:
                    seen.add(k)
                    walls.append(Wall(start=s,end=e,height=3.0,thickness=self.config.wall_thickness,level=lv))
        return walls

    def generate_floors(self):
        bl={}
        for p in self.placements: bl.setdefault(p.floor,[]).append(p.rect)
        res=[]
        for lv,rects in bl.items():
            if rects:
                xs=[r.x for r in rects]; ys=[r.y for r in rects]
                xe=[r.x2 for r in rects]; ye=[r.y2 for r in rects]
                res.append(Floor(boundary=[Point(min(xs),min(ys)),Point(max(xe),min(ys)),
                    Point(max(xe),max(ye)),Point(min(xs),max(ye))],level=lv))
        return res

    def generate_doors(self):
        return [Door(position=Point(p.rect.x+p.rect.width/2,p.rect.y),width=0.9,height=2.1,
            family="KAKTUS-DOOR-STAIR-1000x2100",level=p.floor) for p in self.placements]

    def generate_windows(self):
        return [Window(position=Point(p.rect.x+p.rect.width/2,p.rect.y),width=1.8,height=1.4,
            sill_height=0.9,family="KAKTUS-WIN-1800x1400",level=p.floor)
            for p in self.placements if p.requirement.needs_window]

    def generate_grids(self):
        if not self.placements: return []
        xs=sorted(set(round(p.rect.x,3) for p in self.placements)|set(round(p.rect.x2,3) for p in self.placements))
        ys=sorted(set(round(p.rect.y,3) for p in self.placements)|set(round(p.rect.y2,3) for p in self.placements))
        gs=[]; ym=min(ys)-2; yx=max(ys)+2
        for i,x in enumerate(xs):
            gs.append(Grid(name=chr(65+i) if i<26 else "G"+str(i),start=Point(x,ym),end=Point(x,yx)))
        xm=min(xs)-2; xx=max(xs)+2
        for i,y in enumerate(ys):
            gs.append(Grid(name=str(i+1),start=Point(xm,y),end=Point(xx,y)))
        return gs

    def solve_full(self):
        pl=self.solve()
        return FloorPlan(site=self.site,levels=self.levels,rooms=pl,
            walls=self.generate_walls(),floors=self.generate_floors(),
            doors=self.generate_doors(),windows=self.generate_windows(),
            grids=self.generate_grids())
