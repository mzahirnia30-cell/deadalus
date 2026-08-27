# DAEDALUS BIM Studio

> AI-powered architectural design engine — from site analysis to Revit-ready plans, enforced by Pritzker principles and Iran Building Code.

DAEDALUS BIM Studio is a Python library that automates architectural floor plan generation with:

- **Constraint Solver** — places rooms respecting adjacency, orientation, and site boundaries
- **BIG Idea Diagram Engine** — applies Bjarke Ingels-style massing strategies (carve, stack, loop, rotate, slope, split)
- **Pritzker Engine** — evaluates designs against 12 universal principles from 48 Pritzker Prize winners
- **Iran Building Code** — enforces مبحث ۴ مقررات ملی ساختمان (room dimensions, setbacks, FAR, parking, lighting)
- **Parametric Facade Generator** — produces curved south elevations with 6 facade strategies
- **Program Scheduler** — allocates rooms to floors based on zoning rules (public/private/service)
- **Plan Solver v3** — places rooms on floors with courtyard and split-level support
- **Self-Healing Pipeline** — auto-retries with relaxed constraints when solver fails
- **Revit Connector** — pushes generated plans to Revit via MCP TCP bridge
- **MCP Server** — exposes all modules as MCP tools for any client
- **MIMO 2.5 Plugin** — generates structured prompts for AI-assisted architectural design

## Installation

```bash
# Clone the repository
cd deadalus/daedalus-bim-studio

# Install in development mode
pip install -e ".[dev]"

# Or install dependencies directly
pip install pytest pytest-cov
```

**Requirements:** Python 3.12+

## Quick Start

```python
from daedalus_bim.models import SiteBoundary, Point, RoomRequirement, ZoneType, PrivacyLevel
from daedalus_bim.plan_solver import PlanSolverV3
from daedalus_bim.code.iran import IranBuildingCode

# Define site (trapezoidal)
site = SiteBoundary([
    Point(0, 0), Point(20, 0), Point(18, 15), Point(0, 15)
])

# Define rooms
rooms = [
    RoomRequirement("Living", ZoneType.LIVING, 12, 20, 3.5, 3.5, PrivacyLevel.PUBLIC, [], True, ["Dining"]),
    RoomRequirement("Dining", ZoneType.DINING, 8, 15, 3.0, 3.0, PrivacyLevel.PUBLIC, [], True, ["Living", "Kitchen"]),
    RoomRequirement("Kitchen", ZoneType.KITCHEN, 8, 15, 2.5, 2.5, PrivacyLevel.SEMI_PRIVATE, [], True, ["Dining"]),
    RoomRequirement("Master", ZoneType.BEDROOM, 12, 18, 3.5, 3.5, PrivacyLevel.PRIVATE, [], True, ["Bathroom"]),
    RoomRequirement("Bathroom", ZoneType.BATHROOM, 4, 6, 1.5, 1.5, PrivacyLevel.PRIVATE, [], True, ["Master"]),
]

# Solve floor plan
solver = PlanSolverV3()
plan = solver.solve(site, rooms)

# Check Iran Building Code compliance
code = IranBuildingCode()
report = code.check_compliance(plan, site)
print(f"Compliant: {report.is_compliant}")
print(f"Score: {report.score:.0%}")
print(f"Violations: {report.total_violations}")
```

## Module Overview

| Module | Description | Key Classes |
|--------|-------------|-------------|
| `models` | Core data models | `SiteBoundary`, `RoomRequirement`, `FloorPlan`, `Wall`, `Floor`, `Door`, `Window` |
| `solver/engine` | Constraint Solver v2 | `ConstraintSolver` — greedy placement with adjacency scoring |
| `plan_solver` | Plan Solver v3 | `PlanSolverV3` — courtyard/split-level aware placement |
| `program` | Program Scheduler | `ProgramScheduler` — room-to-floor allocation by zoning rules |
| `big/diagrams` | BIG Idea Diagram Engine | `BIGDiagramEngine` — 6 massing strategies (carve, stack, loop, rotate, slope, split) |
| `pritzker/` | Pritzker Engine (4 modules) | `PritzkerAnalyzer`, `PritzkerGenerator`, `PritzkerEvaluator` — 12 design principles |
| `code/iran` | Iran Building Code | `IranBuildingCode` — مبحث ۴ compliance checker |
| `facade/` | Facade Generator | `FacadeGenerator` — 6 parametric facade strategies |
| `self_heal` | Self-Healing Pipeline | `SelfHealer` — 6 relaxation strategies for failed solves |
| `revit/connector` | Revit MCP Connector | `RevitConnector` — TCP bridge to Revit API |
| `mimo_plugin` | MIMO 2.5 Interface | `MIMOPlugin` — structured prompts for AI architecture generation |
| `cli` | CLI Entry Point | Command-line interface |

## Architecture Pipeline

```
SiteBoundary + RoomRequirements
        ↓
   PritzkerAnalyzer → SiteAnalysis + ProgramAnalysis
        ↓
   DesignDNA (12 principle scores)
        ↓
   BIGDiagramEngine → TransformedVolume (courtyard, offset, etc.)
        ↓
   ProgramScheduler → ProgramAllocation (rooms → floors)
        ↓
   PlanSolverV3 → FloorPlan (rooms, walls, floors, doors, windows)
        ↓
   IranBuildingCode → ComplianceReport (violations + fixes)
        ↓
   FacadeGenerator → FacadeResult (panels, curves, materials)
        ↓
   RevitConnector → Revit Model (via MCP TCP bridge)
```

## Testing

```bash
# Run all 185 tests
python -m pytest tests/ -v

# Run specific test suite
python -m pytest tests/test_iran_code.py -v    # 26 tests — Iran Building Code
python -m pytest tests/test_solver.py -v       # 21 tests — Constraint Solver
python -m pytest tests/test_facade.py -v       # 23 tests — Facade Generator
python -m pytest tests/test_pritzker.py -v     # 22 tests — Pritzker Engine
python -m pytest tests/test_mcp_server.py -v   # 18 tests — MCP Server

# With coverage
python -m pytest tests/ --cov=daedalus_bim --cov-report=term-missing
```

## Test Coverage

| Test File | Assertions | Focus |
|-----------|------------|-------|
| `test_solver.py` | 21 | Edge cases, adjacency, wall/floor/door/window generation |
| `test_integration.py` | 10 | Full villa pipeline: rooms → walls + floors + doors + windows |
| `test_self_heal.py` | 10 | 6 healing strategies, retry logic, report structure |
| `test_big_diagrams.py` | 15 | 6 massing strategies: carve, stack, loop, rotate, slope, split |
| `test_program.py` | 16 | Room-to-floor allocation, zoning rules, courtyard deduction |
| `test_plan_solver.py` | 16 | Floor-level placement, adjacency scoring, orientation |
| `test_pritzker.py` | 22 | 12 principles, DNA fingerprint, architect profiles, evaluation |
| `test_mimo_plugin.py` | 10 | Prompt generation, design pipeline, style comparison |
| `test_facade.py` | 23 | 6 facade strategies, parametric controls, material selection |
| `test_mcp_server.py` | 18 | MCP tool handlers, JSON-RPC protocol |
| `test_iran_code.py` | 26 | Room dimensions, setbacks, FAR, parking, lighting, ventilation |
| **Total** | **185** | **100% pass rate** |

## Iran Building Code (مبحث ۴)

The `IranBuildingCode` checker enforces:

| Rule | Section | Check |
|------|---------|-------|
| Minimum room area | 4.3 | Living ≥12m², Bedroom ≥9m², Kitchen ≥8m² |
| Minimum room width | 4.3 | Living ≥3.0m, Bedroom ≥3.0m, Corridor ≥1.5m |
| Ceiling height | 4.1 | Residential ≥2600mm, Commercial ≥3000mm |
| Setbacks | 5.3 | Front ≥5m, Rear ≥3m, Sides ≥1.5m |
| Natural lighting | 4.2 | Window area ≥ 1/10 of floor area |
| Ventilation | 4.2 | Bathroom and kitchen require windows or shafts |
| Coverage ratio | 5.1 | Max 60% of lot |
| FAR | 5.2 | Residential mid-density ≤2.5 |
| Parking | 11 | 1 space per 100m² built area |
| Corridor width | 4.3 | Residential ≥1.2m |

## BIG Diagram Strategies

Inspired by Bjarke Ingels Group (BIG):

| Strategy | Inspiration | Effect |
|----------|-------------|--------|
| `carve` | 8 House | Cuts courtyard from mass, creates U/L-shape |
| `stack` | VM Houses | Offsets floors vertically for terraces |
| `loop` | Villa GUG | Creates loop around central courtyard |
| `rotate` | Central America | Rotates volumes for dynamic massing |
| `slope` | Hill House | Slopes roof for green roof / landscape merge |
| `split` | Central America | Creates split levels for spatial variety |

## Pritzker Design Principles

12 universal principles extracted from 48 Pritzker Prize winners:

1. **Site Sensitivity** — respond to topography, climate, views
2. **Light Mastery** — natural light as design material
3. **Material Honesty** — express materials authentically
4. **Human Scale** — proportions that feel comfortable
5. **Courtyard/Void** — voids create outdoor rooms
6. **Structural Poetry** — structure as aesthetic expression
7. **Community Focus** — spaces that bring people together
8. **Cultural Identity** — rooted in local context
9. **Process Driven** — form follows process, not just function
10. **Simplicity+Complexity** — simple ideas, rich outcomes
11. **Sustainability** — environmental responsibility
12. **Vitruvian Balance** — firmitas, utilitas, venustas

## Project Structure

```
daedalus-bim-studio/
├── src/daedalus_bim/
│   ├── __init__.py
│   ├── models.py              # Point, Rect, SiteBoundary, Room, Wall, Floor, Door, Window
│   ├── cli.py                 # CLI entry point
│   ├── program.py             # Program Scheduler
│   ├── plan_solver.py         # Plan Solver v3
│   ├── self_heal.py           # Self-Healing Pipeline
│   ├── mimo_plugin.py         # MIMO 2.5 Interface
│   ├── big/
│   │   └── diagrams.py        # BIG Idea Diagram Engine (6 strategies)
│   ├── pritzker/
│   │   ├── principles.py      # 12 design principles + architect profiles
│   │   ├── analyzer.py        # Site + Program analysis
│   │   ├── generator.py       # Massing generation
│   │   └── evaluator.py       # Design evaluation
│   ├── code/
│   │   └── iran.py            # Iran Building Code (مبحث ۴)
│   ├── facade/
│   │   ├── models.py          # Facade data models
│   │   └── generator.py       # Parametric facade generator
│   ├── solver/
│   │   └── engine.py          # Constraint Solver v2
│   └── revit/
│       └── connector.py       # Revit MCP TCP connector
├── mcp_daedalus/
│   ├── __init__.py
│   └── server.py              # MCP Server (JSON-RPC over stdio)
├── tests/                     # 185 tests, all passing
├── examples/
└── README.md
```

## License

Proprietary — DAEDALUS Project
