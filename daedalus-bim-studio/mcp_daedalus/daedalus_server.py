import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import ClientBrief, SiteBoundary, Point, SiteContext
from daedalus_bim.revit.reasoning import ArchitectBrain

TOOLS = []
def tool(name=None, desc=None, schema=None, description=None):
    def deco(fn):
        TOOLS.append({"name": name, "description": desc or description, "inputSchema": schema, "handler": fn})
        return fn
    return deco

@tool(
    name="design_from_brief",
    description="Design a complete house from a client brief. Returns concept, journey, sections, facades, plan, narrative.",
    schema={
        "type": "object",
        "properties": {
            "family_size": {"type": "integer"},
            "ages": {"type": "array", "items": {"type": "integer"}},
            "lifestyle": {"type": "string", "enum": ["family","couple","single","multi-generational","retiree"]},
            "work_from_home": {"type": "boolean", "default": False},
            "spatial_feel": {"type": "string", "enum": ["open","enclosed","flowing","layered"]},
            "indoor_outdoor": {"type": "string", "enum": ["minimal","medium","extensive"]},
            "privacy_level": {"type": "string", "enum": ["high","medium","low"]},
            "climate": {"type": "string", "enum": ["hot_dry","hot_humid","cold","temperate"]},
            "cultural_context": {"type": "string", "default": "iranian"},
            "budget_level": {"type": "string", "enum": ["economy","standard","luxury"]},
            "must_have": {"type": "array", "items": {"type": "string"}},
            "special_rooms": {"type": "array", "items": {"type": "string"}},
            "site_vertices": {"type": "array", "items": {"type": "array", "items": {"type": "number"}}},
            "good_views": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["family_size"],
    },
)
def design_handler(family_size, ages=None, lifestyle="family", work_from_home=False,
    spatial_feel="open", indoor_outdoor="medium", privacy_level="medium",
    climate="hot_dry", cultural_context="iranian", budget_level="standard",
    must_have=None, special_rooms=None, site_vertices=None,
    good_views=None, noise_direction="north"):
    brief = ClientBrief(
        family_size=family_size, ages=ages or [], lifestyle=lifestyle,
        work_from_home=work_from_home, spatial_feel=spatial_feel,
        indoor_outdoor=indoor_outdoor, privacy_level=privacy_level,
        climate=climate, cultural_context=cultural_context,
        budget_level=budget_level, must_have=must_have or [],
        special_rooms=special_rooms or [],
    )
    sb = SiteBoundary([Point(v[0],v[1]) for v in site_vertices]) if site_vertices else SiteBoundary([Point(0,0),Point(20,0),Point(18,15),Point(0,15)])
    sc = SiteContext(best_sun_orientation="south", good_views=good_views or ["south"], noise_level={noise_direction:70}, quiet_sides=["south"])
    result = ArchitectBrain().design_from_brief(brief, sb, sc)
    c, p, n, j, f = result["concept"], result["plan"], result["narrative"], result["journey"], result["facades"]
    return {
        "concept": {"name": c.name, "narrative": c.narrative, "moves": [m.move_type for m in c.moves], "materials": c.materials},
        "journey": [{"space": s["space"], "light": s["light"], "view": s["view"]} for s in j.steps],
        "plan": {"rooms": [{"name": r.name, "area": round(r.area,1), "floor": r.floor, "x": round(r.rect.x,1), "y": round(r.rect.y,1), "w": round(r.rect.width,1), "h": round(r.rect.height,1)} for r in p.rooms], "walls": len(p.walls), "doors": len(p.doors), "windows": len(p.windows)},
        "facades": {o: {"openness": round(v.openness,2), "brise": v.brise_soleil, "materials": v.material_palette} for o,v in f.items()},
        "narrative": {"project": n.project_name, "client": n.client_summary, "concept": n.concept, "sustainability": n.sustainability_story},
    }

def handle(req):
    m = req.get("method",""); rid = req.get("id")
    if m == "initialize": return {"jsonrpc":"2.0","id":rid,"result":{"protocolVersion":"2024-11-05","capabilities":{"tools":{}},"serverInfo":{"name":"daedalus","version":"2.0.0"}}}
    if m == "tools/list": return {"jsonrpc":"2.0","id":rid,"result":{"tools":[{"name":t["name"],"description":t["description"],"inputSchema":t["inputSchema"]} for t in TOOLS]}}
    if m == "tools/call":
        name = req.get("params",{}).get("name",""); args = req.get("params",{}).get("arguments",{})
        h = next((t["handler"] for t in TOOLS if t["name"]==name), None)
        if not h: return {"jsonrpc":"2.0","id":rid,"error":{"code":-32601,"message":"Not found: "+name}}
        try: return {"jsonrpc":"2.0","id":rid,"result":{"content":[{"type":"text","text":json.dumps(h(**args),indent=2)}]}}
        except Exception as e: return {"jsonrpc":"2.0","id":rid,"error":{"code":-32000,"message":str(e)}}
    return {"jsonrpc":"2.0","id":rid,"error":{"code":-32601,"message":"Unknown: "+m}}

if __name__ == "__main__":
    for line in sys.stdin:
        line = line.strip()
        if not line: continue
        try: print(json.dumps(handle(json.loads(line))), flush=True)
        except: print(json.dumps({"jsonrpc":"2.0","error":{"code":-32700,"message":"Parse error"}}), flush=True)
