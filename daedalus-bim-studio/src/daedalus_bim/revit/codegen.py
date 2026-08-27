"""DAEDALUS BIM Studio - Revit C# Code Generator.

Converts a FloorPlan into C# code that can be sent to Revit via
send_code_to_revit (TCP JSON-RPC bridge on port 8080).

Units: The FloorPlan stores coordinates in meters. Revit API uses
internal units (feet) via XYZ(x, y, z). We convert with:
    feet = meters * 1000 / 304.8

The generated C# uses:
- `document` (not `doc`) — the Revit API document variable
- `Transaction` for grouped write operations
- Fully qualified types: Autodesk.Revit.DB.XYZ, Line, etc.
- Dynamic level lookup by name
"""
from __future__ import annotations

from ..models import FloorPlan, Wall, Door, Window, Level, Grid, Point


def m_to_feet(m: float) -> float:
    """Convert meters to Revit internal units (feet)."""
    return round(m * 1000.0 / 304.8, 6)


def mm_to_feet(mm: float) -> float:
    """Convert millimeters to Revit internal units (feet)."""
    return round(mm / 304.8, 6)


class RevitCodegen:
    """Generates C# code for Revit from a FloorPlan."""

    def __init__(self, plan: FloorPlan):
        self.plan = plan

    def generate_all(self) -> str:
        """Generate complete C# code for the entire floor plan."""
        sections = [
            self._header(),
            self._get_levels(),
            self._create_grids(),
            self._create_walls(),
            self._create_floors(),
            self._create_doors(),
            self._create_windows(),
            self._create_rooms(),
            self._footer(),
        ]
        return "\n".join(s for s in sections if s)

    def generate_levels_and_grids(self) -> str:
        """Generate only levels + grids (first pass)."""
        sections = [
            self._header(),
            self._get_levels(),
            self._create_grids(),
            self._footer(),
        ]
        return "\n".join(s for s in sections if s)

    def generate_walls_and_floors(self) -> str:
        """Generate walls + floors (second pass)."""
        sections = [
            self._header(),
            self._get_levels(),
            self._create_walls(),
            self._create_floors(),
            self._footer(),
        ]
        return "\n".join(s for s in sections if s)

    def generate_doors_windows(self) -> str:
        """Generate doors + windows (third pass)."""
        sections = [
            self._header(),
            self._get_levels(),
            self._load_families(),
            self._create_doors(),
            self._create_windows(),
            self._footer(),
        ]
        return "\n".join(s for s in sections if s)

    def generate_rooms(self) -> str:
        """Generate room tags (fourth pass)."""
        sections = [
            self._header(),
            self._get_levels(),
            self._create_rooms(),
            self._footer(),
        ]
        return "\n".join(s for s in sections if s)

    # ------------------------------------------------------------------
    #  Header / Footer
    # ------------------------------------------------------------------

    def _header(self) -> str:
        return """// DAEDALUS BIM Studio - Auto-generated Revit code
// FloorPlan: %d rooms, %d walls, %d doors, %d windows
using System;
using System.Collections.Generic;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Architecture;

var doc = document;
var uidoc = doc.ActiveView.Document != null ? doc.Application.ActiveUIDocument : null;
var levels = new FilteredElementCollector(doc).OfClass(typeof(Level)).Cast<Level>().ToList();
var levelMap = new Dictionary<string, LevelId>();
foreach (var lv in levels) { levelMap[lv.Name] = lv.Id; }
int created = 0;
""" % (
            len(self.plan.rooms),
            len(self.plan.walls),
            len(self.plan.doors),
            len(self.plan.windows),
        )

    def _footer(self) -> str:
        return """
return "Created " + created + " elements";"""

    # ------------------------------------------------------------------
    #  Levels
    # ------------------------------------------------------------------

    def _get_levels(self) -> str:
        """Levels are read from the existing model, not created.
        We build a lookup map from the generated header."""
        lines = ["// Level lookup (from model)"]
        for lv in self.plan.levels:
            lines.append(
                'LevelId lid_%s = levelMap.ContainsKey("%s") ? levelMap["%s"] : levels.First().Id;'
                % (lv.name.lower().replace(" ", "_"), lv.name, lv.name)
            )
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Grids
    # ------------------------------------------------------------------

    def _create_grids(self) -> str:
        if not self.plan.grids:
            return ""

        lines = ["// Grids"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Grids\")) {")
        lines.append("  tx.Start();")
        for g in self.plan.grids:
            sx = m_to_feet(g.start.x)
            sy = m_to_feet(g.start.y)
            ex = m_to_feet(g.end.x)
            ey = m_to_feet(g.end.y)
            lines.append(
                '  try { Grid.Create(doc, Line.CreateBound(new XYZ(%s,%s,0), new XYZ(%s,%s,0))); created++; }'
                % (sx, sy, ex, ey)
            )
            lines.append("  catch (Exception ex) { }")
        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Walls
    # ------------------------------------------------------------------

    def _create_walls(self) -> str:
        if not self.plan.walls:
            return ""

        # Group walls by level
        walls_by_level: dict[int, list[Wall]] = {}
        for w in self.plan.walls:
            walls_by_level.setdefault(w.level, []).append(w)

        lines = ["// Walls"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Walls\")) {")
        lines.append("  tx.Start();")

        # Get wall type
        lines.append("  var wallTypes = new FilteredElementCollector(doc).OfClass(typeof(WallType)).Cast<WallType>().ToList();")
        lines.append("  var wt200 = wallTypes.FirstOrDefault(w => w.Name.Contains(\"200\")) ?? wallTypes.FirstOrDefault();")

        for lv_idx, walls in walls_by_level.items():
            lv_var = "lid_%s" % self.plan.levels[lv_idx].name.lower().replace(" ", "_")
            for w in walls:
                sx = m_to_feet(w.start.x)
                sy = m_to_feet(w.start.y)
                ex = m_to_feet(w.end.x)
                ey = m_to_feet(w.end.y)
                h = m_to_feet(w.height)
                t = m_to_feet(w.thickness)
                lines.append(
                    '  try { var line = Line.CreateBound(new XYZ(%s,%s,0), new XYZ(%s,%s,0));'
                    % (sx, sy, ex, ey)
                )
                lines.append(
                    '    Wall.Create(doc, line, wt200.Id, %s.Id, %s, 0); created++; }'
                    % (lv_var, h)
                )
                lines.append("  catch (Exception ex) { }")

        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Floors
    # ------------------------------------------------------------------

    def _create_floors(self) -> str:
        if not self.plan.floors:
            return ""

        lines = ["// Floors"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Floors\")) {")
        lines.append("  tx.Start();")
        lines.append("  var floorTypes = new FilteredElementCollector(doc).OfClass(typeof(FloorType)).Cast<FloorType>().ToList();")
        lines.append("  var ftConcrete = floorTypes.FirstOrDefault(f => f.Name.Contains(\"Concrete\")) ?? floorTypes.FirstOrDefault();")

        for fl in self.plan.floors:
            lv_var = "lid_%s" % self.plan.levels[fl.level].name.lower().replace(" ", "_")
            pts = ", ".join(
                "new XYZ(%s,%s,0)" % (m_to_feet(p.x), m_to_feet(p.y))
                for p in fl.boundary
            )
            lines.append("  try {")
            lines.append("    var curveArray = new CurveArray();")
            # Create closed loop from boundary points
            for i in range(len(fl.boundary)):
                p1 = fl.boundary[i]
                p2 = fl.boundary[(i + 1) % len(fl.boundary)]
                lines.append(
                    "    curveArray.Append(Line.CreateBound(new XYZ(%s,%s,0), new XYZ(%s,%s,0)));"
                    % (m_to_feet(p1.x), m_to_feet(p1.y), m_to_feet(p2.x), m_to_feet(p2.y))
                )
            lines.append(
                "    doc.Create.NewFloor(curveArray, ftConcrete, %s.Id, false); created++;"
                % lv_var
            )
            lines.append("  } catch (Exception ex) { }")

        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Doors
    # ------------------------------------------------------------------

    def _load_families(self) -> str:
        """Load KAKTUS families if available."""
        return """// Load families
string familyDir = System.IO.Path.Combine(
    System.Environment.GetFolderPath(System.Environment.SpecialFolder.Desktop),
    "deadalus", "revit-families");
var loadedFamilies = new List<Family>();
foreach (var f in System.IO.Directory.GetFiles(familyDir, "*.rfa")) {
    try {
        Family fam;
        doc.LoadFamily(f, out fam);
        if (fam != null) loadedFamilies.Add(fam);
    } catch (Exception ex) { }
}
var doorSymbols = new FilteredElementCollector(doc)
    .OfClass(typeof(FamilySymbol)).Cast<FamilySymbol>()
    .Where(s => s.Family != null && s.Family.Name.Contains("KAKTUS") && s.Family.Name.Contains("DOOR"))
    .ToList();
var windowSymbols = new FilteredElementCollector(doc)
    .OfClass(typeof(FamilySymbol)).Cast<FamilySymbol>()
    .Where(s => s.Family != null && s.Family.Name.Contains("KAKTUS") && s.Family.Name.Contains("WIN"))
    .ToList();
if (doorSymbols.Any()) doorSymbols.First().Activate();
if (windowSymbols.Any()) windowSymbols.First().Activate();
"""

    def _create_doors(self) -> str:
        if not self.plan.doors:
            return ""

        lines = ["// Doors"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Doors\")) {")
        lines.append("  tx.Start();")

        for d in self.plan.doors:
            px = m_to_feet(d.position.x)
            py = m_to_feet(d.position.y)
            lv_var = "lid_%s" % self.plan.levels[d.level].name.lower().replace(" ", "_")
            lines.append("  try {")
            lines.append("    if (doorSymbols.Any()) {")
            lines.append(
                "      var inst = doc.Create.NewFamilyInstance("
                "new XYZ(%s,%s,0), doorSymbols.First(), "
                "doc.GetElement(%s) as Level, "
                "Autodesk.Revit.DB.Structure.StructuralType.NonStructural);"
                % (px, py, lv_var)
            )
            lines.append("      created++;")
            lines.append("    }")
            lines.append("  } catch (Exception ex) { }")

        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Windows
    # ------------------------------------------------------------------

    def _create_windows(self) -> str:
        if not self.plan.windows:
            return ""

        lines = ["// Windows"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Windows\")) {")
        lines.append("  tx.Start();")

        for w in self.plan.windows:
            px = m_to_feet(w.position.x)
            py = m_to_feet(w.position.y)
            sill = m_to_feet(w.sill_height)
            lv_var = "lid_%s" % self.plan.levels[w.level].name.lower().replace(" ", "_")
            lines.append("  try {")
            lines.append("    if (windowSymbols.Any()) {")
            lines.append(
                "      var inst = doc.Create.NewFamilyInstance("
                "new XYZ(%s,%s,%s), windowSymbols.First(), "
                "doc.GetElement(%s) as Level, "
                "Autodesk.Revit.DB.Structure.StructuralType.NonStructural);"
                % (px, py, sill, lv_var)
            )
            lines.append("      created++;")
            lines.append("    }")
            lines.append("  } catch (Exception ex) { }")

        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)

    # ------------------------------------------------------------------
    #  Rooms
    # ------------------------------------------------------------------

    def _create_rooms(self) -> str:
        if not self.plan.rooms:
            return ""

        lines = ["// Room Tags"]
        lines.append("using (var tx = new Transaction(doc, \"DAEDALUS Rooms\")) {")
        lines.append("  tx.Start();")

        for room in self.plan.rooms:
            cx = m_to_feet(room.rect.center.x)
            cy = m_to_feet(room.rect.center.y)
            lv_var = "lid_%s" % self.plan.levels[room.floor].name.lower().replace(" ", "_")
            name = room.name.replace('"', '\\"')
            lines.append("  try {")
            lines.append(
                "    var uv = new UV(%s, %s);" % (cx, cy)
            )
            lines.append(
                "    var rm = doc.Create.NewRoom(doc.GetElement(%s) as Level, uv);" % lv_var
            )
            lines.append('    rm.Name = "%s";' % name)
            lines.append("    created++;")
            lines.append("  } catch (Exception ex) { }")

        lines.append("  tx.Commit();")
        lines.append("}")
        return "\n".join(lines)
