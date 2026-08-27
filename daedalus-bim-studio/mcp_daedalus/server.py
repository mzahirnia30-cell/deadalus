"""DAEDALUS MCP Server - Expose BIM Studio as MCP tools.

Provides architecture-grade AI tools:
- Site analysis and boundary processing
- Constraint-based floor plan solving
- BIG-style idea diagram generation
- Parametric facade generation
- Pritzker-inspired design DNA
- Revit model push via TCP bridge
- Self-healing solver with retry
"""
from __future__ import annotations
import json
import math
from typing import Any

# Import DAEDALUS BIM Studio modules
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))

from daedalus_bim.models import (
    Point, Rect, SiteBoundary, RoomRequirement, RoomPlacement,
    Wall, Floor, Door, Window, Level, Grid, FloorPlan,
    ZoneType, PrivacyLevel, Orientation,
)
from daedalus_bim.solver.engine import ConstraintSolver
from daedalus_bim.plan_solver import PlanSolverV3
from daedalus_bim.program import ProgramScheduler
from daedalus_bim.big.diagrams import BIGDiagramEngine
from daedalus_bim.pritzker.analyzer import PritzkerAnalyzer
from daedalus_bim.pritzker.generator import PritzkerGenerator
from daedalus_bim.pritzker.evaluator import PritzkerEvaluator
from daedalus_bim.pritzker.principles import create_default_dna, get_architect_profile
from daedalus_bim.facade.generator import FacadeGenerator
from daedalus_bim.self_heal import SelfHealer
from daedalus_bim.mimo_plugin import MIMOPlugin


# ======================================================================
#  Tool registry
# ======================================================================

TOOLS: list[dict[str, Any]] = []


def tool(name: str, description: str, input_schema: dict):
    """Register an MCP tool."""
    def decorator(func):
        TOOLS.append({
            "name": name,
            "description": description,
            "inputSchema": input_schema,
            "handler": func,
        })
        return func
    return decorator


# ======================================================================
#  TOOLS
# ======================================================================

@tool(
    name="analyze_site",
    description="Analyze a site boundary: area, aspect ratio, orientation, buildable rect from setbacks. Returns geometry analysis for design decisions.",
    input_schema={
        "type": "object",
        "properties": {
            "vertices": {
                "type": "array",
                "description": "Site boundary vertices as [[x,y], ...] in meters, clockwise from NW",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "setbacks": {
                "type": "object",
                "description": "Setback distances in meters: {north, south, west, east}",
                "properties": {
                    "north": {"type": "number", "default": 3.0},
                    "south": {"type": "number", "default": 3.0},
                    "west": {"type": "number", "default": 1.5},
                    "east": {"type": "number", "default": 1.5},
                },
            },
        },
        "required": ["vertices"],
    },
)
def analyze_site_handler(vertices: list, setbacks: dict = None) -> dict:
    sb = SiteBoundary([Point(v[0], v[1]) for v in vertices])
    setbacks = setbacks or {"north": 3.0, "south": 3.0, "west": 1.5, "east": 1.5}
    buildable = sb.buildable_rect(setbacks)
    return {
        "area": round(sb.area, 2),
        "north_edge": round(sb.north_edge, 2),
        "south_edge": round(sb.south_edge, 2),
        "buildable_rect": {
            "x": round(buildable.x, 2), "y": round(buildable.y, 2),
            "width": round(buildable.width, 2), "height": round(buildable.height, 2),
        },
        "buildable_area": round(buildable.area, 2),
        "utilization": round(buildable.area / sb.area * 100, 1),
    }


@tool(
    name="solve_plan",
    description="Solve a floor plan from room requirements and adjacency constraints. Returns placed rooms, walls, doors, windows, grids.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
                "description": "Site boundary [[x,y], ...]",
            },
            "setbacks": {
                "type": "object",
                "properties": {
                    "north": {"type": "number"}, "south": {"type": "number"},
                    "west": {"type": "number"}, "east": {"type": "number"},
                },
            },
            "levels": {
                "type": "array",
                "description": "Building levels [{name, elevation_mm, index}]",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "elevation_mm": {"type": "number"},
                        "index": {"type": "integer"},
                    },
                },
            },
            "rooms": {
                "type": "array",
                "description": "Room requirements",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "zone_type": {"type": "string"},
                        "min_area": {"type": "number"},
                        "target_area": {"type": "number"},
                        "min_width": {"type": "number"},
                        "min_depth": {"type": "number"},
                        "privacy": {"type": "string"},
                        "needs_window": {"type": "boolean"},
                        "adjacent_to": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["name", "zone_type", "min_area", "target_area", "min_width", "min_depth"],
                },
            },
            "adjacencies": {
                "type": "array",
                "description": "[['roomA', 'roomB', 'strong'|'weak'], ...]",
                "items": {"type": "array"},
            },
        },
        "required": ["site_vertices", "rooms"],
    },
)
def solve_plan_handler(
    site_vertices: list, rooms: list,
    setbacks: dict = None, levels: list = None, adjacencies: list = None,
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    setbacks = setbacks or {"north": 3.0, "south": 3.0, "west": 1.5, "east": 1.5}
    levels = levels or [{"name": "Ground", "elevation_mm": 0, "index": 0}]
    adjacencies = adjacencies or []

    solver = ConstraintSolver()
    solver.set_site(site, setbacks)
    solver.set_levels([Level(l["name"], l["elevation_mm"], l["index"]) for l in levels])

    zone_map = {z.value: z for z in ZoneType}
    privacy_map = {p.value: p for p in PrivacyLevel}
    for r in rooms:
        solver.add_room(RoomRequirement(
            name=r["name"],
            zone_type=zone_map.get(r["zone_type"], ZoneType.LIVING),
            min_area=r["min_area"],
            target_area=r["target_area"],
            min_width=r["min_width"],
            min_height=r["min_depth"],
            privacy=privacy_map.get(r.get("privacy", "public"), PrivacyLevel.PUBLIC),
            needs_window=r.get("needs_window", True),
            adjacent_to=r.get("adjacent_to", []),
        ))
    for a in adjacencies:
        solver.add_adjacency(a[0], a[1], a[2])

    plan = solver.solve_full()
    adj = solver.check_adjacencies()

    return {
        "rooms": len(plan.rooms),
        "walls": len(plan.walls),
        "floors": len(plan.floors),
        "doors": len(plan.doors),
        "windows": len(plan.windows),
        "grids": len(plan.grids),
        "adjacency_score": adj["score"],
        "room_names": [r.name for r in plan.rooms],
        "plan_dict": plan.to_dict(),
    }


@tool(
    name="generate_diagram",
    description="Generate a BIG-style idea diagram (carve/stack/split/loop/rotate/slope) from a site boundary.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "strategy": {
                "type": "string",
                "enum": ["carve", "stack", "split", "loop", "rotate", "slope", "carve+stack", "carve+split"],
                "description": "BIG transformation strategy",
            },
            "floors": {"type": "integer", "default": 3, "description": "Number of floors for stack"},
            "height": {"type": "number", "default": 9.0, "description": "Building height in meters"},
            "angle": {"type": "number", "default": 15.0, "description": "Rotation angle in degrees"},
        },
        "required": ["site_vertices", "strategy"],
    },
)
def generate_diagram_handler(
    site_vertices: list, strategy: str,
    floors: int = 3, height: float = 9.0, angle: float = 15.0,
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    engine = BIGDiagramEngine()
    # Only pass relevant kwargs per strategy
    strat_kw = {}
    if strategy in ('stack',):
        strat_kw['floors'] = floors
    if strategy in ('rotate',):
        strat_kw['angle'] = angle
    d = engine.generate_diagram("design", site, strategy=strategy,
                                height=height, **strat_kw)
    return {
        "strategy": strategy,
        "num_volumes": d.result.num_volumes,
        "courtyards": len(d.result.courtyards),
        "terraces": len(d.result.terraces),
        "split_levels": d.result.split_levels,
        "green_roof": d.result.green_roof,
        "description": d.describe(),
    }


@tool(
    name="generate_facade",
    description="Generate a parametric facade from floor plan + design DNA. Returns panels, curves, materials, and parametric controls.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "wall_segments": {
                "type": "array",
                "description": "Wall segments [[x1,y1,x2,y2], ...] in meters",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "levels": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "elevation_mm": {"type": "number"},
                        "index": {"type": "integer"},
                    },
                },
            },
            "architect_style": {
                "type": "string",
                "enum": ["ando", "zumthor", "gehry", "kere", "aravena", "barragan", "siza", "hadid", "foster", "piano"],
                "description": "Pritzker architect style to emulate",
            },
            "orientation": {
                "type": "string",
                "enum": ["north", "south", "east", "west"],
                "default": "south",
            },
            "height": {
                "type": "number",
                "description": "Facade height override in meters",
            },
        },
        "required": ["site_vertices", "wall_segments"],
    },
)
def generate_facade_handler(
    site_vertices: list, wall_segments: list,
    levels: list = None, architect_style: str = None,
    orientation: str = "south", height: float = None,
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    levels = levels or [{"name": "Ground", "elevation_mm": 0, "index": 0}]
    walls = [Wall(Point(s[0], s[1]), Point(s[2], s[3])) for s in wall_segments]

    plan = FloorPlan(
        site=site,
        levels=[Level(l["name"], l["elevation_mm"], l["index"]) for l in levels],
        rooms=[], walls=walls, floors=[], doors=[], windows=[], grids=[],
    )

    dna = None
    if architect_style:
        pa = PritzkerAnalyzer()
        sa = pa.analyze_site(site)
        dna = pa.generate_design_dna(sa, pa.analyze_program([]), architect_style)

    gen = FacadeGenerator()
    result = gen.generate(plan, dna=dna, facade_orientation=orientation, height=height)
    return result.to_dict()


@tool(
    name="pritzker_analyze",
    description="Analyze a site + program using Pritzker principles. Returns DesignDNA, recommended materials, massing strategy, and evaluation.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "rooms": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "zone_type": {"type": "string"},
                        "min_area": {"type": "number"},
                        "target_area": {"type": "number"},
                    },
                },
            },
            "architect_style": {
                "type": "string",
                "description": "Pritzker architect to emulate (ando, zumthor, gehry, kere, aravena, barragan, siza, hadid, foster, piano)",
            },
            "climate": {
                "type": "string",
                "enum": ["hot", "cold", "temperate"],
                "default": "temperate",
            },
        },
        "required": ["site_vertices"],
    },
)
def pritzker_analyze_handler(
    site_vertices: list, rooms: list = None,
    architect_style: str = None, climate: str = "temperate",
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    rooms = rooms or []

    zone_map = {z.value: z for z in ZoneType}
    privacy_map = {p.value: p for p in PrivacyLevel}
    room_reqs = [
        RoomRequirement(
            name=r["name"],
            zone_type=zone_map.get(r.get("zone_type", "living"), ZoneType.LIVING),
            min_area=r.get("min_area", 10),
            target_area=r.get("target_area", 15),
            min_width=3, min_height=3,
            privacy=PrivacyLevel.PUBLIC,
        )
        for r in rooms
    ]

    analyzer = PritzkerAnalyzer()
    sa = analyzer.analyze_site(site)
    pa = analyzer.analyze_program(room_reqs)
    dna = analyzer.generate_design_dna(sa, pa, architect_style or "")

    generator = PritzkerGenerator()
    massing = generator.generate_massing(dna, site)
    materials = generator.suggest_materials(dna, climate)

    evaluator = PritzkerEvaluator()
    evaluation = evaluator.evaluate(dna)

    result = {
        "dna": dna.to_dict(),
        "massing": {
            "strategy": massing.strategy,
            "num_volumes": len(massing.volumes),
        },
        "materials": materials,
        "evaluation": {
            "total_score": round(evaluation.total_score, 2),
            "rating": evaluation.rating,
        },
    }
    if architect_style:
        comp = evaluator.compare_with_architect(dna, architect_style)
        result["comparison"] = comp
    return result


@tool(
    name="self_heal_solve",
    description="Solve a floor plan with automatic retry and constraint relaxation on failure.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
            },
            "setbacks": {
                "type": "object",
                "properties": {
                    "north": {"type": "number"}, "south": {"type": "number"},
                    "west": {"type": "number"}, "east": {"type": "number"},
                },
            },
            "levels": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "elevation_mm": {"type": "number"},
                        "index": {"type": "integer"},
                    },
                },
            },
            "rooms": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "zone_type": {"type": "string"},
                        "min_area": {"type": "number"},
                        "target_area": {"type": "number"},
                        "min_width": {"type": "number"},
                        "min_depth": {"type": "number"},
                        "privacy": {"type": "string"},
                        "needs_window": {"type": "boolean"},
                    },
                    "required": ["name", "zone_type", "min_area", "target_area", "min_width", "min_depth"],
                },
            },
            "adjacencies": {
                "type": "array",
                "items": {"type": "array"},
            },
            "max_attempts": {
                "type": "integer",
                "default": 6,
                "description": "Maximum healing attempts",
            },
        },
        "required": ["site_vertices", "rooms"],
    },
)
def self_heal_solve_handler(
    site_vertices: list, rooms: list,
    setbacks: dict = None, levels: list = None,
    adjacencies: list = None, max_attempts: int = 6,
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    setbacks = setbacks or {"north": 3.0, "south": 3.0, "west": 1.5, "east": 1.5}
    levels = levels or [{"name": "Ground", "elevation_mm": 0, "index": 0}]
    adjacencies = adjacencies or []

    zone_map = {z.value: z for z in ZoneType}
    privacy_map = {p.value: p for p in PrivacyLevel}
    room_reqs = [
        RoomRequirement(
            name=r["name"],
            zone_type=zone_map.get(r["zone_type"], ZoneType.LIVING),
            min_area=r["min_area"],
            target_area=r["target_area"],
            min_width=r["min_width"],
            min_height=r["min_depth"],
            privacy=privacy_map.get(r.get("privacy", "public"), PrivacyLevel.PUBLIC),
            needs_window=r.get("needs_window", True),
        )
        for r in rooms
    ]
    level_objs = [Level(l["name"], l["elevation_mm"], l["index"]) for l in levels]

    healer = SelfHealer(max_attempts=max_attempts)
    report = healer.heal(site, setbacks, level_objs, room_reqs, adjacencies=adjacencies)

    result = {
        "healed": report.healed,
        "total_attempts": report.total_attempts,
        "report": healer.log_report(report),
    }
    if report.final_plan:
        result["plan"] = report.final_plan.to_dict()
        result["rooms_placed"] = len(report.final_plan.rooms)
    return result


# ======================================================================
#  MCP Protocol Handler
# ======================================================================

def handle_request(request: dict) -> dict:
    """Handle a JSON-RPC 2.0 request."""
    method = request.get("method", "")
    req_id = request.get("id")

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {
                    "name": "daedalus-bim-studio",
                    "version": "1.0.0",
                },
            },
        }

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "tools": [
                    {"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]}
                    for t in TOOLS
                ],
            },
        }

    if method == "tools/call":
        tool_name = request.get("params", {}).get("name", "")
        arguments = request.get("params", {}).get("arguments", {})
        handler = next((t["handler"] for t in TOOLS if t["name"] == tool_name), None)
        if handler is None:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": f"Tool not found: {tool_name}"},
            }
        try:
            result = handler(**arguments)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(result, indent=2)}],
                },
            }
        except Exception as e:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32000, "message": str(e)},
            }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


# ======================================================================
#  Stdio transport (for direct MCP usage)
# ======================================================================

def main():
    """Run MCP server over stdio."""
    import sys
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
            response = handle_request(request)
            print(json.dumps(response), flush=True)
        except json.JSONDecodeError:
            print(json.dumps({
                "jsonrpc": "2.0",
                "error": {"code": -32700, "message": "Parse error"},
            }), flush=True)


if __name__ == "__main__":
    main()

# ======================================================================
#  UNIFIED TOOL: architect_design
# ======================================================================

from daedalus_bim.revit.reasoning import ArchitectBrain

@tool(
    name="architect_design",
    description="Unified architectural design: input site + rooms, output complete FloorPlan with walls/doors/windows ready for Revit. Uses ArchitectBrain spatial reasoning engine with Perceive-Think-Act-Observe loop.",
    input_schema={
        "type": "object",
        "properties": {
            "site_vertices": {
                "type": "array",
                "items": {"type": "array", "items": {"type": "number"}},
                "description": "Site boundary [[x,y], ...] in meters",
            },
            "rooms": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "zone_type": {"type": "string"},
                        "min_area": {"type": "number"},
                        "target_area": {"type": "number"},
                        "min_width": {"type": "number"},
                        "min_depth": {"type": "number"},
                        "privacy": {"type": "string", "enum": ["public","semi","private","service"]},
                        "needs_window": {"type": "boolean", "default": True},
                        "adjacent_to": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["name", "zone_type", "min_area", "target_area"],
                },
                "description": "Room schedule",
            },
            "climate": {"type": "string", "enum": ["hot_dry","hot_humid","cold","temperate"], "default": "hot_dry"},
            "cultural_context": {"type": "string", "default": "iranian"},
            "max_iterations": {"type": "integer", "default": 5},
        },
        "required": ["site_vertices", "rooms"],
    },
)
def architect_design_handler(
    site_vertices: list, rooms: list,
    climate: str = "hot_dry", cultural_context: str = "iranian", max_iterations: int = 5,
) -> dict:
    site = SiteBoundary([Point(v[0], v[1]) for v in site_vertices])
    zone_map = {z.value: z for z in ZoneType}
    privacy_map = {p.value: p for p in PrivacyLevel}
    room_reqs = [
        RoomRequirement(
            name=r["name"],
            zone_type=zone_map.get(r["zone_type"], ZoneType.LIVING),
            min_area=r.get("min_area", 10),
            target_area=r.get("target_area", r.get("min_area", 10) * 1.2),
            min_width=r.get("min_width", 3),
            min_height=r.get("min_depth", 3),
            privacy=privacy_map.get(r.get("privacy", "public"), PrivacyLevel.PUBLIC),
            needs_window=r.get("needs_window", True),
            adjacent_to=r.get("adjacent_to", []),
        )
        for r in rooms
    ]
    brain = ArchitectBrain()
    brain.max_iterations = max_iterations
    plan = brain.design(site, room_reqs, climate=climate, cultural_context=cultural_context)
    brain_d = brain.to_dict()
    return {
        "plan": plan.to_dict(),
        "rooms": [
            {"name": r.name, "area": round(r.area, 2), "floor": r.floor,
             "rect": {"x": round(r.rect.x,2), "y": round(r.rect.y,2), "w": round(r.rect.width,2), "h": round(r.rect.height,2)}}
            for r in plan.rooms
        ],
        "walls": len(plan.walls),
        "doors": len(plan.doors),
        "windows": len(plan.windows),
        "grids": len(plan.grids),
        "brain": brain_d,
    }
