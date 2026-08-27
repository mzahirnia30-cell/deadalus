# DAEDALUS BIM Studio — Examples

Runnable examples demonstrating the full architectural design pipeline.

## Quick Start

```bash
# From the daedalus-bim-studio directory
cd daedalus-bim-studio

# Run the full pipeline demo
python examples/full_pipeline.py

# Run with custom output path
python examples/full_pipeline.py --output my_results.json
```

## Available Examples

### `full_pipeline.py` — Complete Design Pipeline

Runs all 8 stages of the DAEDALUS BIM Studio pipeline:

| Step | Module | What it does |
|------|--------|-------------|
| 1 | `models` | Define trapezoidal site (22×15m) + 12-room villa program |
| 2 | `pritzker.analyzer` | Analyze site geometry + generate DesignDNA (12 principles) |
| 3 | `big.diagrams` | Generate BIG-style massing with courtyard (carve strategy) |
| 4 | `program` | Allocate rooms to 2 floors (public→GF, private→1F) |
| 5 | `plan_solver` | Place rooms, generate walls/floors/doors/windows/grids |
| 6 | `facade.generator` | Parametric south facade with 6 strategy types |
| 7 | `code.iran` | Iran Building Code compliance (مبحث ۴) |
| 8 | Export | Save everything to `output.json` |

**Sample output:**

```
============================================================
  DAEDALUS BIM Studio — Full Pipeline Demo
============================================================

▸ Step 1: Define Site + Rooms
  Site area: 307.5 m²
  Rooms: 12

▸ Step 2: Pritzker Analysis → DesignDNA
  DNA name: auto-Ando
  Top 3 principles:
    courtyard_void            score=0.72  weight=0.10  weighted=0.072
    material_honesty          score=0.68  weight=0.08  weighted=0.054
    light_mastery             score=0.65  weight=0.10  weighted=0.065

▸ Step 3: BIG Diagram Generation (carve)
  Strategy:    carve (courtyard)
  Volumes:     4
  Courtyards:  1

▸ Step 4: Program Scheduling → Floor Assignments
  Floors: 2
  Placed: 12/12
  Utilization: 78%

▸ Step 5: Plan Solving → FloorPlan
  Rooms placed: 12
  Walls: 48
  Doors: 12
  Windows: 11

▸ Step 6: Facade Generation
  Strategy:     arcade
  Panels:       24
  Total area:   108.5 m²

▸ Step 7: Iran Building Code Compliance (مبحث ۴)
  Compliant:    ✅ YES
  Score:        85%
  Violations:   2

============================================================
  Pipeline Complete
============================================================
  Total time: 0.12s
  Output:     examples/output.json
```

## Output Format

The `output.json` file contains:

```json
{
  "pipeline": "DAEDALUS BIM Studio v0.1.0",
  "timestamp": "2026-08-27 15:30:00",
  "plan": {
    "site_area": 307.5,
    "levels": 2,
    "rooms": 12,
    "walls": 48,
    "floors": 2,
    "doors": 12,
    "windows": 11,
    "grids": 18
  },
  "facade": {
    "strategy": "arcade",
    "panel_count": 24,
    "total_area": 108.5,
    "materials": ["arch_concrete", "wood_accent"],
    "controls": {
      "panel_width": 1.5,
      "panel_height": 3.0,
      "depth_amplitude": 0.3,
      "perforation": 0.3,
      "curvature": 0.5
    }
  },
  "compliance": {
    "compliant": true,
    "score": 0.85,
    "total_checked": 20,
    "total_passed": 18,
    "violations": [...],
    "critical": 0,
    "warnings": 2
  }
}
```

## Customization

### Change the site shape

Edit `step1_define_site()` in `full_pipeline.py`:

```python
# Rectangular site
site = SiteBoundary([
    Point(0, 0), Point(20, 0), Point(20, 15), Point(0, 15),
])

# L-shaped site
site = SiteBoundary([
    Point(0, 0), Point(15, 0), Point(15, 10),
    Point(8, 10), Point(8, 15), Point(0, 15),
])
```

### Change the BIG strategy

```python
diagram = engine.generate_diagram("My Villa", site, strategy="stack", height=9.0)
diagram = engine.generate_diagram("My Villa", site, strategy="carve+split")
diagram = engine.generate_diagram("My Villa", site, strategy="loop")
```

### Change the architect influence

```python
dna = analyzer.generate_design_dna(site_analysis, program_analysis, architect="Zumthor")
# Options: "Ando", "Zumthor", "Gehry", "Kere", "Aravena",
#          "Barragan", "Siza", "Hadid", "Foster", "Piano"
```

### Change room program

```python
rooms = [
    RoomRequirement("Master", ZoneType.BEDROOM, 20, 28, 5.0, 5.0,
                    PrivacyLevel.PRIVATE, [Orientation.SOUTH], True, []),
    RoomRequirement("Pool",   ZoneType.POOL,    40, 50, 8.0, 6.0,
                    PrivacyLevel.PUBLIC, [Orientation.SOUTH], False, []),
]
```

## Architecture Pipeline

```
SiteBoundary + RoomRequirements
        ↓
   PritzkerAnalyzer → DesignDNA (12 principles)
        ↓
   BIGDiagramEngine → TransformedVolume (courtyard)
        ↓
   ProgramScheduler → ProgramAllocation (rooms → floors)
        ↓
   PlanSolverV3 → FloorPlan (walls, floors, doors, windows)
        ↓
   IranBuildingCode → ComplianceReport (violations + fixes)
        ↓
   FacadeGenerator → FacadeResult (panels, curves, materials)
        ↓
   output.json → Revit Connector → Revit Model
```

## Requirements

- Python 3.12+
- No external dependencies (pure Python)
- Install: `pip install -e .` from `daedalus-bim-studio/`
