"""DAEDALUS BIM Studio - BIG Idea Diagram Engine"""
from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional
from ..models import Point, Rect, SiteBoundary


class TransformType(Enum):
    STACK = "stack"
    CARVE = "carve"
    ROTATE = "rotate"
    STRETCH = "stretch"
    SLOPE = "slope"
    LOOP = "loop"
    SPLIT = "split"


@dataclass
class MassingVolume:
    x: float; y: float; z: float
    width: float; depth: float; height: float
    rotation: float = 0.0

    @property
    def footprint(self): return Rect(self.x, self.y, self.width, self.depth)
    @property
    def volume_m3(self): return self.width * self.depth * self.height
    @property
    def top(self): return self.z + self.height
    @property
    def x2(self): return self.x + self.width
    @property
    def y2(self): return self.y + self.depth


@dataclass
class TransformedVolume:
    volumes: list = field(default_factory=list)
    courtyards: list = field(default_factory=list)
    terraces: list = field(default_factory=list)
    green_roof: bool = False
    split_levels: bool = False
    description: str = ""

    @property
    def total_footprint(self): return sum(v.volume_m3 for v in self.volumes)
    @property
    def num_volumes(self): return len(self.volumes)


@dataclass
class DesignDiagram:
    name: str
    site: SiteBoundary
    transforms: list = field(default_factory=list)
    result: object = None

    def add_transform(self, ttype, params):
        self.transforms.append({"type": ttype, "params": params})

    def describe(self):
        lines = [f"Design: {self.name}", f"Site: {self.site.area:.0f} m2"]
        for i, t in enumerate(self.transforms):
            lines.append(f"  Step {i+1}: {t[chr(116)+chr(121)+chr(112)+chr(101)].value}({t[chr(112)+chr(97)+chr(114)+chr(97)+chr(109)+chr(115)]})")
        if self.result:
            lines.append(f"  Result: {self.result.num_volumes} volumes, {len(self.result.courtyards)} courtyards")
        return chr(10).join(lines)


class BIGDiagramEngine:

    def create_bounding_box(self, site, height=10.0):
        xs = [p.x for p in site.vertices]
        ys = [p.y for p in site.vertices]
        return MassingVolume(min(xs), min(ys), 0, max(xs)-min(xs), max(ys)-min(ys), height)

    def apply_stack(self, vol, floors=2, offset_x=0.5, offset_y=0.5):
        r = TransformedVolume(description=f"Stacked {floors} floors")
        fh = vol.height / floors
        for i in range(floors):
            r.volumes.append(MassingVolume(vol.x+offset_x*i, vol.y+offset_y*i, vol.z+i*fh, vol.width, vol.depth, fh))
            if i > 0:
                r.terraces.append(Rect(vol.x, vol.y, vol.width-offset_x*i, vol.depth-offset_y*i))
        return r

    def apply_carve(self, vol, courtyard_ratio=0.3, position="center"):
        cw = vol.width * courtyard_ratio
        ch = vol.depth * courtyard_ratio
        cx = vol.x + (vol.width - cw) / 2
        if position == "center": cy = vol.y + (vol.depth - ch) / 2
        elif position == "south": cy = vol.y
        else: cy = vol.y + vol.depth - ch
        court = Rect(cx, cy, cw, ch)
        r = TransformedVolume(description=f"Carved {cw:.1f}x{ch:.1f}m courtyard")
        r.courtyards.append(court)
        if position == "center":
            if court.y2 < vol.y2: r.volumes.append(MassingVolume(vol.x, court.y2, vol.z, vol.width, vol.y2-court.y2, vol.height))
            if court.y > vol.y: r.volumes.append(MassingVolume(vol.x, vol.y, vol.z, vol.width, court.y-vol.y, vol.height))
            if cx > vol.x: r.volumes.append(MassingVolume(vol.x, court.y, vol.z, cx-vol.x, ch, vol.height))
            if vol.x2 > court.x2: r.volumes.append(MassingVolume(court.x2, court.y, vol.z, vol.x2-court.x2, ch, vol.height))
        else:
            r.volumes.append(MassingVolume(vol.x, court.y2, vol.z, vol.width, vol.y2-court.y2, vol.height))
            if cx > vol.x: r.volumes.append(MassingVolume(vol.x, court.y, vol.z, cx-vol.x, ch, vol.height))
            if vol.x2 > court.x2: r.volumes.append(MassingVolume(court.x2, court.y, vol.z, vol.x2-court.x2, ch, vol.height))
        return r

    def apply_rotate(self, vol, angle=45.0):
        return TransformedVolume(volumes=[MassingVolume(vol.x, vol.y, vol.z, vol.width, vol.depth, vol.height, angle)], description=f"Rotated {angle}deg")

    def apply_slope(self, vol, slope_start=0.0, slope_end=None):
        if slope_end is None: slope_end = vol.height * 0.5
        return TransformedVolume(volumes=[vol], green_roof=True, description=f"Sloped roof {slope_start}-{slope_end}m")

    def apply_loop(self, vol, courtyard_ratio=0.4):
        cw = vol.width * courtyard_ratio; ch = vol.depth * courtyard_ratio
        cx = vol.x + (vol.width - cw) / 2; cy = vol.y + (vol.depth - ch) / 2
        court = Rect(cx, cy, cw, ch); w1 = (vol.width - cw) / 2
        r = TransformedVolume(courtyards=[court], description="Loop around courtyard")
        r.volumes.append(MassingVolume(vol.x, vol.y, vol.z, w1, vol.depth, vol.height))
        r.volumes.append(MassingVolume(cx+cw, vol.y, vol.z, w1, vol.depth, vol.height))
        r.volumes.append(MassingVolume(vol.x, court.y2, vol.z, vol.width, vol.y2-court.y2, vol.height))
        return r

    def apply_split(self, vol, split_offset=1.5):
        hw = vol.width / 2
        r = TransformedVolume(split_levels=True, description=f"Split level {split_offset}m")
        r.volumes.append(MassingVolume(vol.x, vol.y, vol.z+split_offset/2, hw, vol.depth, vol.height-split_offset/2))
        r.volumes.append(MassingVolume(vol.x+hw, vol.y, vol.z, hw, vol.depth, vol.height-split_offset/2))
        return r

    def generate_diagram(self, name, site, strategy="carve", height=7.2, **kw):
        d = DesignDiagram(name=name, site=site)
        vol = self.create_bounding_box(site, height)
        d.add_transform(TransformType.STRETCH, {"to": "site"})
        methods = {"carve": self.apply_carve, "stack": self.apply_stack, "loop": self.apply_loop,
                   "rotate": self.apply_rotate, "slope": self.apply_slope, "split": self.apply_split}
        if "+" in strategy:
            parts = strategy.split("+")
            r1 = methods[parts[0]](vol, **kw)
            d.add_transform(TransformType(parts[0]), kw)
            if r1.volumes:
                r2 = methods[parts[1]](r1.volumes[0])
                d.add_transform(TransformType(parts[1]), {})
                r2.courtyards = r1.courtyards; d.result = r2
            else: d.result = r1
        else:
            d.add_transform(TransformType(strategy), kw)
            d.result = methods.get(strategy, self.apply_carve)(vol, **kw)
        return d
