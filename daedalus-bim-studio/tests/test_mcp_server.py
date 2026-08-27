"""DAEDALUS BIM Studio - MCP Server Tests (pytest)."""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from mcp_daedalus.server import handle_request, TOOLS
import pytest


# ---- Fixtures ----

SITE_VERTICES = [[0, 0], [20, 0], [20, 15], [0, 15]]

SAMPLE_ROOMS = [
    {"name": "Living", "zone_type": "living", "min_area": 12, "target_area": 16,
     "min_width": 4, "min_depth": 4, "privacy": "public", "needs_window": True},
    {"name": "Bedroom", "zone_type": "bedroom", "min_area": 10, "target_area": 14,
     "min_width": 3, "min_depth": 4, "privacy": "private", "needs_window": True},
    {"name": "Kitchen", "zone_type": "kitchen", "min_area": 8, "target_area": 12,
     "min_width": 3, "min_depth": 4, "privacy": "semi", "needs_window": True},
]

SAMPLE_WALLS = [[0, 0, 15, 0], [0, 5, 15, 5], [0, 0, 0, 5], [15, 0, 15, 5]]

SAMPLE_LEVELS = [
    {"name": "Ground", "elevation_mm": 0, "index": 0},
    {"name": "First", "elevation_mm": 3200, "index": 1},
]


# ---- Protocol tests ----

def test_initialize():
    resp = handle_request({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert resp["result"]["serverInfo"]["name"] == "daedalus-bim-studio"
    assert resp["result"]["protocolVersion"] == "2024-11-05"

def test_tools_list():
    resp = handle_request({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    tools = resp["result"]["tools"]
    assert len(tools) >= 6
    names = [t["name"] for t in tools]
    assert "analyze_site" in names
    assert "solve_plan" in names
    assert "generate_diagram" in names
    assert "generate_facade" in names
    assert "pritzker_analyze" in names
    assert "self_heal_solve" in names

def test_tool_not_found():
    resp = handle_request({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                           "params": {"name": "nonexistent", "arguments": {}}})
    assert "error" in resp
    assert resp["error"]["code"] == -32601

def test_method_not_found():
    resp = handle_request({"jsonrpc": "2.0", "id": 4, "method": "unknown", "params": {}})
    assert "error" in resp


# ---- analyze_site ----

def test_analyze_site():
    resp = handle_request({"jsonrpc": "2.0", "id": 10, "method": "tools/call",
                           "params": {"name": "analyze_site",
                                      "arguments": {"vertices": SITE_VERTICES}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["area"] > 0
    assert result["buildable_area"] > 0
    assert result["utilization"] > 0

def test_analyze_site_with_setbacks():
    resp = handle_request({"jsonrpc": "2.0", "id": 11, "method": "tools/call",
                           "params": {"name": "analyze_site",
                                      "arguments": {"vertices": SITE_VERTICES,
                                                     "setbacks": {"north": 5, "south": 5, "west": 3, "east": 3}}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["buildable_area"] < result["area"]


# ---- solve_plan ----

def test_solve_plan():
    resp = handle_request({"jsonrpc": "2.0", "id": 20, "method": "tools/call",
                           "params": {"name": "solve_plan",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "rooms": SAMPLE_ROOMS,
                                                     "levels": SAMPLE_LEVELS}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["rooms"] >= 2
    assert result["walls"] > 0
    assert result["adjacency_score"] >= 0

def test_solve_plan_with_adjacencies():
    adj = [["Living", "Kitchen", "strong"]]
    resp = handle_request({"jsonrpc": "2.0", "id": 21, "method": "tools/call",
                           "params": {"name": "solve_plan",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "rooms": SAMPLE_ROOMS,
                                                     "levels": SAMPLE_LEVELS,
                                                     "adjacencies": adj}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["adjacency_score"] >= 0


# ---- generate_diagram ----

def test_generate_diagram_carve():
    resp = handle_request({"jsonrpc": "2.0", "id": 30, "method": "tools/call",
                           "params": {"name": "generate_diagram",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "strategy": "carve"}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["num_volumes"] >= 1
    assert result["courtyards"] >= 1

def test_generate_diagram_stack():
    resp = handle_request({"jsonrpc": "2.0", "id": 31, "method": "tools/call",
                           "params": {"name": "generate_diagram",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "strategy": "stack", "floors": 3}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["num_volumes"] == 3

def test_generate_diagram_split():
    resp = handle_request({"jsonrpc": "2.0", "id": 32, "method": "tools/call",
                           "params": {"name": "generate_diagram",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "strategy": "split"}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["split_levels"] is True


# ---- generate_facade ----

def test_generate_facade():
    resp = handle_request({"jsonrpc": "2.0", "id": 40, "method": "tools/call",
                           "params": {"name": "generate_facade",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "wall_segments": SAMPLE_WALLS}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["panel_count"] > 0
    assert result["total_area"] > 0

def test_generate_facade_with_style():
    resp = handle_request({"jsonrpc": "2.0", "id": 41, "method": "tools/call",
                           "params": {"name": "generate_facade",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "wall_segments": SAMPLE_WALLS,
                                                     "architect_style": "hadid"}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["panel_count"] > 0


# ---- pritzker_analyze ----

def test_pritzker_analyze():
    resp = handle_request({"jsonrpc": "2.0", "id": 50, "method": "tools/call",
                           "params": {"name": "pritzker_analyze",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "rooms": [{"name": "L", "zone_type": "living",
                                                                 "min_area": 15, "target_area": 20}]}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["dna"]["total_score"] > 0
    assert result["evaluation"]["total_score"] > 0
    assert len(result["materials"]) > 0

def test_pritzker_with_architect():
    resp = handle_request({"jsonrpc": "2.0", "id": 51, "method": "tools/call",
                           "params": {"name": "pritzker_analyze",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "architect_style": "ando",
                                                     "climate": "hot"}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert "comparison" in result
    assert result["comparison"]["similarity"] > 0


# ---- self_heal_solve ----

def test_self_heal_solve():
    resp = handle_request({"jsonrpc": "2.0", "id": 60, "method": "tools/call",
                           "params": {"name": "self_heal_solve",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "rooms": SAMPLE_ROOMS}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["healed"] is True
    assert result["total_attempts"] >= 1


# ---- Error handling ----

def test_solve_plan_invalid_site():
    resp = handle_request({"jsonrpc": "2.0", "id": 70, "method": "tools/call",
                           "params": {"name": "solve_plan",
                                      "arguments": {"site_vertices": [[0,0]], "rooms": []}}})
    # Should either error or handle gracefully
    assert "result" in resp or "error" in resp

def test_facade_no_walls():
    resp = handle_request({"jsonrpc": "2.0", "id": 71, "method": "tools/call",
                           "params": {"name": "generate_facade",
                                      "arguments": {"site_vertices": SITE_VERTICES,
                                                     "wall_segments": []}}})
    result = json.loads(resp["result"]["content"][0]["text"])
    assert result["panel_count"] > 0  # still generates with default width


# T19: architect_design - unified tool
def test_architect_design():
    req = {
        "method": "tools/call",
        "id": "19",
        "params": {
            "name": "architect_design",
            "arguments": {
                "site_vertices": [[0,0],[20,0],[20,15],[0,15]],
                "rooms": [
                    {"name": "Living", "zone_type": "living", "min_area": 20, "target_area": 25, "privacy": "public"},
                    {"name": "Kitchen", "zone_type": "kitchen", "min_area": 10, "target_area": 12, "privacy": "semi"},
                    {"name": "Master", "zone_type": "bedroom", "min_area": 16, "target_area": 20, "privacy": "private"},
                ],
                "climate": "hot_dry",
                "cultural_context": "iranian",
            },
        },
    }
    resp = handle_request(req)
    assert resp["result"], "No result in response"
    data = json.loads(resp["result"]["content"][0]["text"])
    assert "plan" in data
    assert "rooms" in data
    assert "brain" in data
    assert data["walls"] > 0
    assert data["brain"]["iteration"] >= 1

# T20: architect_design - portrait site
def test_architect_design_portrait():
    req = {
        "method": "tools/call",
        "id": "20",
        "params": {
            "name": "architect_design",
            "arguments": {
                "site_vertices": [[0,0],[8,0],[8,20],[0,20]],
                "rooms": [
                    {"name": "Living", "zone_type": "living", "min_area": 20, "target_area": 25, "privacy": "public"},
                    {"name": "Bedroom", "zone_type": "bedroom", "min_area": 12, "target_area": 15, "privacy": "private"},
                ],
            },
        },
    }
    resp = handle_request(req)
    data = json.loads(resp["result"]["content"][0]["text"])
    assert len(data["rooms"]) >= 1
