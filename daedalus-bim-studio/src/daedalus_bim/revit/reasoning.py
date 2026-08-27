"""DAEDALUS Architect Brain."""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

from ..models import (SiteBoundary, Point, Rect, RoomRequirement, RoomPlacement, Wall, Floor, Door, Window, Level, Grid, FloorPlan, ZoneType, PrivacyLevel, Orientation)
from .knowledge import ArchitectKnowledge, ClimateStrategy

class DesignPhase(Enum):
    PERCEIVE = "perceive"
    THINK = "think"
    ACT = "act"
    OBSERVE = "observe"
    REFINE = "refine"
    DONE = "done"

@dataclass
class SiteAnalysis:
    area: float
    width: float
    depth: float
    orientation: str
    buildable: Optional[Rect] = None
    sun_exposure: dict = field(default_factory=dict)
    wind_direction: str = ""
    views: list = field(default_factory=list)
    constraints: list = field(default_factory=list)
    opportunities: list = field(default_factory=list)

@dataclass
class DesignDecision:
    phase: DesignPhase
    action: str
    description: str
    parameters: dict = field(default_factory=dict)
    confidence: float = 0.8
    rationale: str = ""

@dataclass
class EvaluationResult:
    score: float
    passed: bool
    issues: list = field(default_factory=list)
    suggestions: list = field(default_factory=list)
    metrics: dict = field(default_factory=dict)

@dataclass
class DesignIteration:
    phase: DesignPhase
    decisions: list
    result: Optional[FloorPlan] = None
    evaluation: Optional[EvaluationResult] = None

class ArchitectBrain:
    def __init__(self, knowledge=None):
        self.knowledge = knowledge or ArchitectKnowledge()
        self.history = []
        self.max_iterations = 5
        self.iteration = 0

    def perceive(self, site, rooms, climate="hot_dry", cultural_context="iranian"):
        xs = [p.x for p in site.vertices]
        ys = [p.y for p in site.vertices]
        w = max(xs) - min(xs)
        d = max(ys) - min(ys)
        orientation = "landscape" if w > d else "portrait"
        setbacks = self._get_setbacks(cultural_context)
        buildable = site.buildable_rect(setbacks)
        sun = {"south":8.0,"east":4.0,"west":4.0,"north":2.0}
        opps = []
        if buildable.area > 200: opps.append("courtyard_plan")
        if w > 12: opps.append("split_level")
        if "pool" in [r.zone_type.value for r in rooms]: opps.append("water_feature")
        if any("master" in r.name.lower() or "suite" in r.name.lower() for r in rooms): opps.append("private_terrace")
        cons = []
        if buildable.width < 10: cons.append("narrow_site")
        if buildable.height < 12: cons.append("shallow_site")
        if site.area < 150: cons.append("small_site")
        return SiteAnalysis(area=site.area, width=w, depth=d, orientation=orientation, buildable=buildable, sun_exposure=sun, wind_direction="south", views=["south"], constraints=cons, opportunities=opps)

    def think(self, analysis, rooms, climate="hot_dry"):
        decisions = []
        ce = ClimateStrategy(climate) if climate in [c.value for c in ClimateStrategy] else ClimateStrategy.HOT_DRY
        zones = list(set(r.zone_type for r in rooms))
        patterns = self.knowledge.suggest_patterns(climate=ce, zones=zones, site_area=analysis.area)
        if patterns:
            b = patterns[0]
            decisions.append(DesignDecision(phase=DesignPhase.THINK, action="select_strategy", description="Strategy: "+b.name, parameters={"pattern":b.name,"moves":b.spatial_moves}, confidence=0.9, rationale="Best for "+climate))
        zl = "south" if analysis.orientation=="landscape" else "ground"
        pz = "north" if analysis.orientation=="landscape" else "first"
        desc = "Lateral" if analysis.orientation=="landscape" else "Vertical"
        decisions.append(DesignDecision(phase=DesignPhase.THINK, action="zone_layout", description=desc+": public "+zl+", private "+pz, parameters={"public_zone":zl,"private_zone":pz}, confidence=0.85))
        if "narrow_site" in analysis.constraints:
            decisions.append(DesignDecision(phase=DesignPhase.THINK, action="light_strategy", description="Light slots", parameters={"strategy":"light_slots"}, confidence=0.8))
        else:
            decisions.append(DesignDecision(phase=DesignPhase.THINK, action="light_strategy", description="Courtyard light", parameters={"strategy":"courtyard_light"}, confidence=0.85))
        if analysis.views:
            decisions.append(DesignDecision(phase=DesignPhase.THINK, action="view_framing", description="Frame views", parameters={"directions":analysis.views}, confidence=0.75))
        return decisions

    def act(self, site, rooms, decisions, levels=None):
        if levels is None: levels = [Level("Ground Floor",0.0,0), Level("First Floor",3.5,1)]
        pl = self._place_rooms(rooms, site, decisions, levels)
        w = self._gen_walls(pl)
        fl = [Floor(boundary=list(site.vertices), level=lv.index) for lv in levels]
        d = self._gen_doors(pl)
        wi = self._gen_windows(pl, site)
        g = self._gen_grids(site)
        return FloorPlan(site=site, levels=levels, rooms=pl, walls=w, floors=fl, doors=d, windows=wi, grids=g)

    def observe(self, plan, rooms, site):
        issues = []; suggestions = []; m = {}
        m["rooms_placed"] = len(plan.rooms); m["rooms_required"] = len(rooms)
        for req in rooms:
            placed = [p for p in plan.rooms if p.name == req.name]
            if not placed:
                issues.append({"type":"missing_room","room":req.name})
                suggestions.append("Place "+req.name); continue
            for p in placed:
                if p.area < req.min_area * 0.9:
                    issues.append({"type":"room_too_small","room":req.name,"actual":p.area,"required":req.min_area})
        cors = [p for p in plan.rooms if p.requirement.zone_type == ZoneType.CORRIDOR]
        for c in cors:
            md = min(c.rect.width, c.rect.height)
            if md < 1.2: issues.append({"type":"corridor_too_narrow","actual":md,"min":1.2})
        m["doors"] = len(plan.doors); m["windows"] = len(plan.windows)
        rwo = 0
        for req in rooms:
            if req.needs_window:
                placed = [p for p in plan.rooms if p.name == req.name]
                hw = any(self._room_has_win(p.rect, plan.windows) for p in placed)
                if not hw and placed: rwo += 1; suggestions.append("Add window to "+req.name)
        m["rooms_without_windows"] = rwo
        total = len(rooms) + 5; pc = len(plan.rooms) + 5 - len(issues)
        score = max(0.0, pc / max(total, 1))
        p = len([i for i in issues if i.get("type") in ("missing_room","corridor_too_narrow")]) == 0
        return EvaluationResult(score=score, passed=p, issues=issues, suggestions=suggestions, metrics=m)

    def design(self, site, rooms, climate="hot_dry", cultural_context="iranian", levels=None):
        for i in range(self.max_iterations):
            self.iteration = i + 1
            analysis = self.perceive(site, rooms, climate, cultural_context)
            decisions = self.think(analysis, rooms, climate)
            plan = self.act(site, rooms, decisions, levels)
            evaluation = self.observe(plan, rooms, site)
            self.history.append(DesignIteration(phase=DesignPhase.OBSERVE, decisions=decisions, result=plan, evaluation=evaluation))
            if evaluation.passed and evaluation.score > 0.7: return plan
            if evaluation.issues: rooms = self._refine(rooms, evaluation)
        best = max(self.history, key=lambda h: h.evaluation.score if h.evaluation else 0)
        return best.result

    def _get_setbacks(self, context):
        if context == "iranian": return {"north":3.0,"south":5.0,"east":1.5,"west":1.5}
        return {"north":3.0,"south":3.0,"east":1.5,"west":1.5}

    def _place_rooms(self, rooms, site, decisions, levels):
        xs = [p.x for p in site.vertices]; ys = [p.y for p in site.vertices]
        min_x, max_x = min(xs), max(xs); min_y, max_y = min(ys), max(ys)
        mw = max_x - min_x - 6.0; md = max_y - min_y - 6.0
        sr = sorted(rooms, key=lambda r: {PrivacyLevel.PUBLIC:0,PrivacyLevel.SEMI_PRIVATE:1,PrivacyLevel.PRIVATE:2,PrivacyLevel.SERVICE:3}.get(r.privacy,4))
        pub = [r for r in sr if r.privacy in (PrivacyLevel.PUBLIC,PrivacyLevel.SEMI_PRIVATE)]
        priv = [r for r in sr if r.privacy == PrivacyLevel.PRIVATE]
        svc = [r for r in sr if r.privacy == PrivacyLevel.SERVICE]
        fa = {0: pub+svc[:1], 1: priv+svc[1:]}
        placements = []
        for fi, fr in fa.items():
            cx = min_x+3.0; cy = min_y+3.0; rh = 0
            for room in fr:
                w = max(room.min_width, (room.target_area/max(room.min_height,1))**0.5*1.2)
                h = max(room.min_height, room.target_area/max(w,0.1))
                w = min(w, mw); h = min(h, md)
                if cx+w > max_x-3.0: cx=min_x+3.0; cy+=rh+0.2; rh=0
                if cy+h > max_y-3.0: break
                placements.append(RoomPlacement(requirement=room, rect=Rect(cx,cy,w,h), floor=fi))
                cx += w+0.2; rh = max(rh, h)
        return placements

    def _gen_walls(self, placements):
        walls = []; seen = set()
        for pl in placements:
            r = pl.rect
            for s in [(r.x,r.y,r.x2,r.y),(r.x2,r.y,r.x2,r.y2),(r.x,r.y2,r.x2,r.y2),(r.x,r.y,r.x,r.y2)]:
                k = (round(min(s[0],s[2]),2),round(min(s[1],s[3]),2),round(max(s[0],s[2]),2),round(max(s[1],s[3]),2))
                if k not in seen: seen.add(k); walls.append(Wall(start=Point(s[0],s[1]),end=Point(s[2],s[3]),level=pl.floor))
        return walls

    def _gen_doors(self, placements):
        doors = []
        for i,p1 in enumerate(placements):
            for p2 in placements[i+1:]:
                if self._adj(p1.rect,p2.rect):
                    mid = self._mid(p1.rect,p2.rect)
                    if mid: doors.append(Door(position=mid, level=p1.floor))
        return doors

    def _gen_windows(self, placements, site):
        wins = []; xs=[p.x for p in site.vertices]; ys=[p.y for p in site.vertices]
        minx,maxx=min(xs),max(xs); miny,maxy=min(ys),max(ys)
        for pl in placements:
            if not pl.requirement.needs_window: continue
            r=pl.rect; mg=0.5
            for x1,y1,x2,y2,d in [(r.x,r.y,r.x,r.y2,"west"),(r.x2,r.y,r.x2,r.y2,"east"),(r.x,r.y,r.x2,r.y,"south"),(r.x,r.y2,r.x2,r.y2,"north")]:
                if ((d=="west" and abs(r.x-minx)<mg) or (d=="east" and abs(r.x2-maxx)<mg) or (d=="south" and abs(r.y-miny)<mg) or (d=="north" and abs(r.y2-maxy)<mg)):
                    wins.append(Window(position=Point((x1+x2)/2,(y1+y2)/2), level=pl.floor)); break
        return wins

    def _gen_grids(self, site):
        xs=[p.x for p in site.vertices]; ys=[p.y for p in site.vertices]
        minx,maxx=min(xs),max(xs); miny,maxy=min(ys),max(ys)
        grids=[]; x=minx; idx=0
        while x<=maxx: grids.append(Grid(name=chr(65+idx),start=Point(x,miny),end=Point(x,maxy))); x+=6.0; idx+=1
        y=miny; idx=1
        while y<=maxy: grids.append(Grid(name=str(idx),start=Point(minx,y),end=Point(maxx,y))); y+=6.0; idx+=1
        return grids

    def _adj(self, r1, r2, tol=0.3):
        if abs(r1.x2-r2.x)<tol and not(r1.y2<=r2.y or r2.y2<=r1.y): return True
        if abs(r2.x2-r1.x)<tol and not(r1.y2<=r2.y or r2.y2<=r1.y): return True
        if abs(r1.y2-r2.y)<tol and not(r1.x2<=r2.x or r2.x2<=r1.x): return True
        if abs(r2.y2-r1.y)<tol and not(r1.x2<=r2.x or r2.x2<=r1.x): return True
        return False

    def _mid(self, r1, r2):
        tol=0.3
        if abs(r1.x2-r2.x)<tol:
            yo=max(r1.y,r2.y)+min(r1.y2,r2.y2)-max(r1.y,r2.y)
            if yo>0: return Point(r1.x2,(max(r1.y,r2.y)+min(r1.y2,r2.y2))/2)
        if abs(r2.x2-r1.x)<tol:
            yo=max(r1.y,r2.y)+min(r1.y2,r2.y2)-max(r1.y,r2.y)
            if yo>0: return Point(r1.x,(max(r1.y,r2.y)+min(r1.y2,r2.y2))/2)
        if abs(r1.y2-r2.y)<tol:
            xo=max(r1.x,r2.x)+min(r1.x2,r2.x2)-max(r1.x,r2.x)
            if xo>0: return Point((max(r1.x,r2.x)+min(r1.x2,r2.x2))/2,r1.y2)
        if abs(r2.y2-r1.y)<tol:
            xo=max(r1.x,r2.x)+min(r1.x2,r2.x2)-max(r1.x,r2.x)
            if xo>0: return Point((max(r1.x,r2.x)+min(r1.x2,r2.x2))/2,r1.y)
        return None

    def _room_has_win(self, rr, windows, tol=0.5):
        for w in windows:
            if abs(w.position.x-rr.x)<tol or abs(w.position.x-rr.x2)<tol or abs(w.position.y-rr.y)<tol or abs(w.position.y-rr.y2)<tol: return True
        return False

    def _refine(self, rooms, evaluation):
        refined = list(rooms)
        for issue in evaluation.issues:
            if issue.get("type")=="room_too_small":
                for i,r in enumerate(refined):
                    if r.name==issue["room"]:
                        refined[i]=RoomRequirement(name=r.name,zone_type=r.zone_type,min_area=issue["required"],target_area=issue["required"]*1.1,min_width=r.min_width,min_height=r.min_height,privacy=r.privacy,preferred_orientation=r.preferred_orientation,needs_window=r.needs_window,adjacent_to=r.adjacent_to,avoid_adjacent=r.avoid_adjacent)
        return refined

    def to_dict(self):
        le = self.history[-1].evaluation if self.history and self.history[-1].evaluation else None
        return {"iteration":self.iteration,"max_iterations":self.max_iterations,"history_length":len(self.history),"last_evaluation":{"score":le.score,"passed":le.passed,"issues":len(le.issues)} if le else None}
