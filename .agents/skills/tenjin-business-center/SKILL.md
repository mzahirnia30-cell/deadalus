---
name: tenjin-business-center
description: >-
  Modeling skill for Tenjin Business Center II (OMA / Shohei Shigematsu, Fukuoka,
  2026). Encodes verified project facts, the authoritative program stack (B2-F18,
  62,720 sqm), OMA's design moves, and the exact Revit MCP tool payloads needed to
  reproduce the massing inside Revit 2026 via mcp-servers-for-revit.
---

# Tenjin Business Center II - OMA (Fukuoka, 2026)

## Project facts (verified via ArchDaily 1184460 + OMA + Fukuoka City)
- Site: Tenjin, Fukuoka, Japan (Tenjin Big Bang rezoning district)
- Architect: OMA - Shohei Shigematsu (Partner-in-Charge)
- Client: Fukuoka Jisho
- Opened: 2026-08-04
- Floors: 2 basements + 18 above ground (B2..F18)
- Gross floor area: 62,720 sqm
- Structure: steel + concrete composite high-rise; typical office floor-to-floor 4,000 mm

## Program stack (authoritative)
| Level | Program | Area (sqm) |
|-------|---------|-----------:|
| B2 | Gourmet street / BOH / parking support | part of 12,800 |
| B1 | Gourmet street, Lawson | part of 12,800 |
| F1 | Retail concourse, Starbucks Reserve, Kafer ALPS KITCHEN | 5,590 (retail total) |
| F2 | Business lobby, Junkudo bookstore | 5,590 (retail total) |
| F3 | Junkudo, Fukuoka Innovation Lab incubator | 5,590 (retail total) |
| F4 | Reboot! (creative office) | 4,760 (total F4-F5) |
| F5 | Reboot! + Accelarium top platform | part of 4,760 |
| F6-F18 | Offices | 39,570 |
| Mech | Mechanical / BOH floors | 12,800 total w/ basements |

## Signature design moves (model these)
1. Accelarium: 7-storey atrium (B2-F5) with cascading planted platforms and
   suspended escalators -> model as a slab-void column of floors B2..F5.
2. South edge/corner retreat: the volume pulls back from the street toward
   Fukuoka City Hall Plaza -> south-west corner stepping of the podium/tower.
3. Pixelated/eroded facade articulation at the bottom and side elevations ->
   expressed as stepped wall segments at podium corners.
4. High-transparency glazing on active corners (retail/lobby faces).
5. Material palette: exposed steel, wood, terrazzo, pin lighting (interior).

## Revit MCP tool registry (mcp-servers-for-revit, port 8083, mm units)
- create_grid: { lines: [{ start: {x,y}, end: {x,y} }], typeId? }
- create_level: { data: [{ name, elevation }] }  (mm)
- create_line_based_element: { category: 'Walls', data: [{ start:{x,y,z}, end:{x,y,z}, typeId? }] }
- create_surface_based_element: { category: 'Floors', data: [{ outerLoop: [{x,y,z}], typeId? }] }
- create_point_based_element: { category: 'Structural Columns', data: [{ position:{x,y,z} }] }
- create_room: { data: [{ name, basePoint:{x,y,z} }] }
- create_dimensions: { data: [{ start:{x,y,z}, end:{x,y,z}, offset? }] }
- analyze_model_statistics: {} -> counts of levels/walls/floors/rooms

## Execution rules
1. Always batch items in one call per type (data arrays), never per-item.
2. Omit typeId to let Revit resolve project-default types (verified fallback
   in CreateLineElementCommand.cs / CreateSurfaceElementCommand.cs).
3. Coordinate origin = building base; Z=0 at F1 slab; negative Z for basements.
4. After geometry, run analyze_model_statistics and report the counts.
5. Honest boundary: Accelarium voids, curtain-wall mullions and interior
   fit-out are beyond the current toolset - state it, never fake it.
