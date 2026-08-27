"""DAEDALUS Architect Brain - Spatial Reasoning Engine."""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional
from ..models import (SiteBoundary, Point, Rect, RoomRequirement, RoomPlacement, Wall, Floor, Door, Window, Level, Grid, FloorPlan, ZoneType, PrivacyLevel, Orientation)
from .knowledge import ArchitectKnowledge, ClimateStrategy

class DesignPhase(Enum):
    PERCEIVE = "perceive"; THINK = "think"; ACT = "act"; OBSERVE = "observe"; REFINE = "refine"; DONE = "done"

@dataclass
class SiteAnalysis:
    area: float; width: float; depth: float; orientation: str
    buildable: Optional[Rect] = None; sun_exposure: dict = field(default_factory=dict)
    wind_direction: str = ""; views: list = field(default_factory=list)
    constraints: list = field(default_factory=list); opportunities: list = field(default_factory=list)

@dataclass
class DesignDecision:
    phase: DesignPhase; action: str; description: str
    parameters: dict = field(default_factory=dict); confidence: float = 0.8; rationale: str = ""

@dataclass
class EvaluationResult:
    score: float; passed: bool
    issues: list = field(default_factory=list); suggestions: list = field(default_factory=list)
    metrics: dict = field(default_factory=dict)

@dataclass
class DesignIteration:
    phase: DesignPhase; decisions: list
    result: Optional[FloorPlan] = None; evaluation: Optional[EvaluationResult] = None

class ArchitectBrain:
    def __init__(self, knowledge=None):
        self.knowledge = knowledge or ArchitectKnowledge()
        self.history = []; self.max_iterations = 5; self.iteration = 0

    def perceive(self, site, rooms, climate="hot_dry", cultural_context="iranian"):
        xs = [p.x for p in site.vertices]; ys = [p.y for p in site.vertices]
        w = max(xs)-min(xs); d = max(ys)-min(ys)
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
        decisions.append(DesignDecision(phase=DesignPhase.THINK, action="zone_layout", description="Zoning", parameters={"public_zone":zl,"private_zone":pz}, confidence=0.85))
        decisions.append(DesignDecision(phase=DesignPhase.THINK, action="light_strategy", description="Courtyard light", parameters={"strategy":"courtyard_light"}, confidence=0.85))
        return decisions

    def act(self, site, rooms, decisions, levels=None):
        if levels is None: levels = [Level("Ground Floor",0.0,0), Level("First Floor",3.5,1)]
        pl = self._place_rooms_adj(rooms, site, decisions, levels)
        w = self._gen_walls(pl)
        fl = [Floor(boundary=list(site.vertices), level=lv.index) for lv in levels]
        d = self._gen_doors(pl)
        wi = self._gen_windows_ext(pl, site)
        g = self._gen_grids(site)
        return FloorPlan(site=site, levels=levels, rooms=pl, walls=w, floors=fl, doors=d, windows=wi, grids=g)

    def observe(self, plan, rooms, site):
        issues = []; suggestions = []; m = {}
        m["rooms_placed"] = len(plan.rooms); m["rooms_required"] = len(rooms)
        for req in rooms:
            placed = [p for p in plan.rooms if p.name == req.name]
            if not placed:
                issues.append({"type":"missing_room","room":req.name,"min_area":req.min_area})
                suggestions.append("Place "+req.name); continue
            for p in placed:
                if p.area < req.min_area * 0.8:
                    issues.append({"type":"room_too_small","room":req.name,"actual":p.area,"required":req.min_area})
        # ADJACENCY CHECK
        for req in rooms:
            for adj_name in req.adjacent_to:
                p1 = [p for p in plan.rooms if p.name == req.name]
                p2 = [p for p in plan.rooms if p.name == adj_name]
                if p1 and p2:
                    for a in p1:
                        for b in p2:
                            if not self._adj(a.rect, b.rect, tol=0.5):
                                dx = min(abs(a.rect.x2-b.rect.x),abs(b.rect.x2-a.rect.x),abs(a.rect.y2-b.rect.y),abs(b.rect.y2-a.rect.y))
                                issues.append({"type":"not_adjacent","room":req.name,"target":adj_name,"distance":round(dx,1)})
                                suggestions.append("Move "+req.name+" next to "+adj_name)
        cors = [p for p in plan.rooms if p.requirement.zone_type == ZoneType.CORRIDOR]
        for c in cors:
            md = min(c.rect.width, c.rect.height)
            if md < 1.2: issues.append({"type":"corridor_too_narrow","actual":md,"min":1.2})
        m["doors"] = len(plan.doors); m["windows"] = len(plan.windows)
        m["walls"] = len(plan.walls)
        total = len(rooms) + 5; pc = len(plan.rooms) + 5 - len(issues)
        score = max(0.0, pc / max(total, 1))
        critical = [i for i in issues if i.get("type") in ("missing_room","corridor_too_narrow")]
        return EvaluationResult(score=score, passed=len(critical)==0, issues=issues, suggestions=suggestions, metrics=m)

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

    def brief_to_rooms(self, brief):
        """Translate a ClientBrief into RoomRequirements.
        
        This is where architecture happens:
        - WHO lives here determines room types and sizes
        - WHAT they need determines spatial relationships
        - HOW they live determines privacy and flow
        """
        from ..models import RoomRequirement, ZoneType, PrivacyLevel, Orientation
        rooms = []
        
        # CORE ROOMS — always needed
        # Living room scales with family size
        living_area = max(15, brief.family_size * 5)
        rooms.append(RoomRequirement('Living', ZoneType.LIVING, living_area, living_area*1.2, 4, 5, PrivacyLevel.PUBLIC, [], True, []))
        
        # Dining — if family > 1
        if brief.family_size > 1:
            dining_area = max(10, brief.family_size * 3)
            rooms.append(RoomRequirement('Dining', ZoneType.DINING, dining_area, dining_area*1.2, 3, 4, PrivacyLevel.PUBLIC, [], True, ['Living']))
        
        # Kitchen — always needed
        kitchen_area = 10 if brief.budget_level == 'economy' else 14 if brief.budget_level == 'standard' else 20
        rooms.append(RoomRequirement('Kitchen', ZoneType.KITCHEN, kitchen_area, kitchen_area*1.2, 3, 4, PrivacyLevel.SEMI_PRIVATE, [], True, ['Dining']))
        
        # BEDROOMS — based on family size and composition
        ages = brief.ages or [30] * brief.family_size
        adults = sum(1 for a in ages if a >= 18)
        children = sum(1 for a in ages if a < 18)
        
        # Master bedroom
        master_area = 20 if brief.budget_level == 'luxury' else 16
        rooms.append(RoomRequirement('Master', ZoneType.BEDROOM, master_area, master_area*1.2, 4, 5, PrivacyLevel.PRIVATE, [], True, ['MasterBath']))
        
        # Master bathroom
        rooms.append(RoomRequirement('MasterBath', ZoneType.BATHROOM, 6, 8, 2, 3, PrivacyLevel.PRIVATE, [], False, []))
        
        # Children bedrooms
        for i in range(children):
            child_area = 14 if brief.budget_level == 'luxury' else 12
            rooms.append(RoomRequirement(f'Bed{i+1}', ZoneType.BEDROOM, child_area, child_area*1.2, 3, 4, PrivacyLevel.PRIVATE, [], True, []))
        
        # Guest bedroom if multi-generational
        if brief.lifestyle == 'multi-generational':
            rooms.append(RoomRequirement('Guest', ZoneType.BEDROOM, 14, 16, 3, 4, PrivacyLevel.PRIVATE, [], True, []))
        
        # Shared bathroom
        if brief.family_size > 2:
            rooms.append(RoomRequirement('Bath', ZoneType.BATHROOM, 5, 6, 2, 3, PrivacyLevel.PRIVATE, [], False, []))
        
        # WORK FROM HOME
        if brief.work_from_home:
            rooms.append(RoomRequirement('Office', ZoneType.STUDY, 10, 12, 3, 3, PrivacyLevel.PRIVATE, [], True, []))
        
        # SPECIAL ROOMS
        for sr in brief.special_rooms:
            if sr == 'prayer_room':
                rooms.append(RoomRequirement('Prayer', ZoneType.RECREATION, 8, 10, 3, 3, PrivacyLevel.PRIVATE, [], True, []))
            elif sr == 'home_theater':
                rooms.append(RoomRequirement('Theater', ZoneType.RECREATION, 15, 20, 4, 5, PrivacyLevel.PRIVATE, [], False, []))
            elif sr == 'gym':
                rooms.append(RoomRequirement('Gym', ZoneType.RECREATION, 12, 15, 3, 5, PrivacyLevel.PRIVATE, [], True, []))
        
        # OUTDOOR — based on indoor_outdoor preference
        if brief.indoor_outdoor in ('medium', 'extensive'):
            if 'courtyard' in brief.must_have or brief.cultural_context == 'iranian':
                rooms.append(RoomRequirement('Courtyard', ZoneType.GARDEN, 20, 30, 4, 5, PrivacyLevel.PUBLIC, [], False, []))
            if 'pool' in brief.must_have:
                rooms.append(RoomRequirement('Pool', ZoneType.POOL, 25, 40, 5, 8, PrivacyLevel.PRIVATE, [], False, []))
            if brief.indoor_outdoor == 'extensive':
                rooms.append(RoomRequirement('Garden', ZoneType.GARDEN, 30, 50, 5, 6, PrivacyLevel.PUBLIC, [], False, []))
        
        # HASHTI — if Iranian context
        if brief.cultural_context == 'iranian':
            rooms.append(RoomRequirement('Hashti', ZoneType.FOYER, 6, 8, 2, 4, PrivacyLevel.SEMI_PRIVATE, [], True, ['Living']))
        
        # ENTRY — always needed
        rooms.append(RoomRequirement('Entry', ZoneType.FOYER, 4, 6, 2, 3, PrivacyLevel.PUBLIC, [], True, ['Living']))
        
        return rooms

    def design_from_brief(self, brief, site_boundary, site_context=None):
        """Full pipeline: brief -> concept -> journey -> sections -> facades -> plan -> narrative."""
        from ..concept import ConceptGenerator
        from ..sequencer import SpatialSequencer
        from ..section import SectionDesigner
        from ..narrative import NarrativeGenerator
        from ..facade.concept_facade import ConceptFacadeGenerator

        # 1. Convert brief to rooms
        rooms = self.brief_to_rooms(brief)

        # 2. Generate concepts
        gen = ConceptGenerator()
        concepts = gen.generate(brief, site_context)
        concept = concepts[0] if concepts else None

        # 3. Design spatial journey
        journey = SpatialSequencer().sequence(brief, concept, rooms) if concept else None

        # 4. Design sections
        sections = SectionDesigner().design(brief, concept) if concept else []

        # 5. Generate facades
        facades = ConceptFacadeGenerator().generate(brief, concept, site_context) if concept else {}

        # 6. Generate floor plan
        decisions = self.think(self.perceive(site_boundary, rooms, brief.climate, brief.cultural_context), rooms, brief.climate) if concept else []
        plan = self.act(site_boundary, rooms, decisions)

        # 7. Write narrative
        narrative = NarrativeGenerator().generate(brief, site_context, concept, journey, sections, plan) if concept else None

        return {
            "concept": concept,
            "concepts": concepts,
            "journey": journey,
            "sections": sections,
            "facades": facades,
            "plan": plan,
            "narrative": narrative,
        }

    def _place_rooms_adj(self, rooms, site, decisions, levels):
        xs = [p.x for p in site.vertices]; ys = [p.y for p in site.vertices]
        min_x, max_x = min(xs), max(xs); min_y, max_y = min(ys), max(ys)
        mw = max_x - min_x - 6.0; md = max_y - min_y - 6.0
        # Group by floor based on privacy
        pub = [r for r in rooms if r.privacy in (PrivacyLevel.PUBLIC,PrivacyLevel.SEMI_PRIVATE)]
        priv = [r for r in rooms if r.privacy == PrivacyLevel.PRIVATE]
        svc = [r for r in rooms if r.privacy == PrivacyLevel.SERVICE]
        fa = {0: pub+svc[:1], 1: priv+svc[1:]}
        placements = []
        placed_map = {}  # name -> RoomPlacement
        for fi, fr in fa.items():
            # Topological sort: deps first so neighbors are already placed
            fr_sorted = []
            placed_names = set()
            remaining = list(fr)
            all_names = {r.name for r in fr}
            while remaining:
                ready = [r for r in remaining if all(a in placed_names or a not in all_names for a in r.adjacent_to)]
                if not ready: ready = remaining[:1]
                for r in ready:
                    fr_sorted.append(r)
                    placed_names.add(r.name)
                    remaining.remove(r)
            cx = min_x+3.0; cy = min_y+3.0; rh = 0
            for room in fr_sorted:
                w = max(room.min_width, (room.target_area/max(room.min_height,1))**0.5*1.2)
                h = max(room.min_height, room.target_area/max(w,0.1))
                w = min(w, mw); h = min(h, md)
                # Try to place adjacent to required neighbors
                placed_pos = None
                for adj_name in room.adjacent_to:
                    if adj_name in placed_map:
                        adj_p = placed_map[adj_name]
                        # Place to the right of neighbor
                        nx = adj_p.rect.x2 + 0.2
                        ny = adj_p.rect.y
                        if nx + w <= max_x - 3.0 and ny + h <= max_y - 3.0:
                            placed_pos = (nx, ny); break
                        # Place below neighbor
                        nx2 = adj_p.rect.x
                        ny2 = adj_p.rect.y2 + 0.2
                        if nx2 + w <= max_x - 3.0 and ny2 + h <= max_y - 3.0:
                            placed_pos = (nx2, ny2); break
                if placed_pos:
                    px, py = placed_pos
                else:
                    # Default sequential placement
                    if cx + w > max_x - 3.0: cx = min_x+3.0; cy += rh + 0.2; rh = 0
                    if cy + h > max_y - 3.0: break
                    px, py = cx, cy
                pl = RoomPlacement(requirement=room, rect=Rect(px, py, w, h), floor=fi)
                placements.append(pl)
                placed_map[room.name] = pl
                if not placed_pos: cx += w + 0.2; rh = max(rh, h)
        return placements

    def _gen_windows_ext(self, placements, site):
        wins = []; xs=[p.x for p in site.vertices]; ys=[p.y for p in site.vertices]
        minx,maxx=min(xs),max(xs); miny,maxy=min(ys),max(ys)
        for pl in placements:
            if not pl.requirement.needs_window: continue
            r=pl.rect; mg=1.0  # 1m tolerance for "touching boundary"
            placed = False
            for x1,y1,x2,y2,d in [(r.x,r.y,r.x,r.y2,"west"),(r.x2,r.y,r.x2,r.y2,"east"),(r.x,r.y,r.x2,r.y,"south"),(r.x,r.y2,r.x2,r.y2,"north")]:
                if placed: break
                if ((d=="west" and r.x < minx+mg) or (d=="east" and r.x2 > maxx-mg) or (d=="south" and r.y < miny+mg) or (d=="north" and r.y2 > maxy-mg)):
                    wins.append(Window(position=Point((x1+x2)/2,(y1+y2)/2), level=pl.floor)); placed=True
            # If no exterior wall, place window on ANY wall facing outward
            if not placed:
                # Pick the wall closest to site boundary
                best_d = 999; best_wall = None
                for x1,y1,x2,y2,d in [(r.x,r.y,r.x,r.y2,"west"),(r.x2,r.y,r.x2,r.y2,"east"),(r.x,r.y,r.x2,r.y,"south"),(r.x,r.y2,r.x2,r.y2,"north")]:
                    if d=="west": dist=r.x-minx
                    elif d=="east": dist=maxx-r.x2
                    elif d=="south": dist=r.y-miny
                    else: dist=maxy-r.y2
                    if dist < best_d: best_d=dist; best_wall=(x1,x1,y1,y2)
                if best_wall:
                    wx = best_wall[0]; wins.append(Window(position=Point(wx,(best_wall[2]+best_wall[3])/2), level=pl.floor))
        return wins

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

    def _refine(self, rooms, evaluation):
        refined = list(rooms)
        for issue in evaluation.issues:
            if issue.get("type")=="room_too_small":
                for i,r in enumerate(refined):
                    if r.name==issue["room"]:
                        refined[i]=RoomRequirement(name=r.name,zone_type=r.zone_type,min_area=issue["required"],target_area=issue["required"]*1.1,min_width=r.min_width,min_height=r.min_height,privacy=r.privacy,preferred_orientation=r.preferred_orientation,needs_window=r.needs_window,adjacent_to=r.adjacent_to,avoid_adjacent=r.avoid_adjacent)
            elif issue.get("type")=="missing_room":
                # Reduce area requirement for missing rooms
                for i,r in enumerate(refined):
                    if r.name==issue["room"]:
                        new_min = r.min_area * 0.7
                        refined[i]=RoomRequirement(name=r.name,zone_type=r.zone_type,min_area=new_min,target_area=new_min*1.1,min_width=max(2.0,r.min_width*0.8),min_height=max(2.0,r.min_height*0.8),privacy=r.privacy,preferred_orientation=r.preferred_orientation,needs_window=r.needs_window,adjacent_to=r.adjacent_to,avoid_adjacent=r.avoid_adjacent)
        return refined

    def to_dict(self):
        le = self.history[-1].evaluation if self.history and self.history[-1].evaluation else None
        return {"iteration":self.iteration,"max_iterations":self.max_iterations,"history_length":len(self.history),"last_evaluation":{"score":le.score,"passed":le.passed,"issues":len(le.issues)} if le else None}
