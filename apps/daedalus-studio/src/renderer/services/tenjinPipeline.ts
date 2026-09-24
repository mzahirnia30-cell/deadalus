// tenjinPipeline - deterministic command-plan generator that rebuilds
// Tenjin Business Center II (OMA, Fukuoka 2026) inside Revit via the
// mcp-servers-for-revit bridge. Every step maps 1:1 to a real MCP tool
// with schema-validated args (mm units, batch data arrays).
import { TENJIN } from './tenjinData';

export interface Pt { x: number; y: number; z: number }
export interface TenjinStep {
  id: string;
  label: string;
  phase: 'datum' | 'structure' | 'envelope' | 'interior' | 'observe';
  tool: string;
  args: unknown;
  detail: string;
}
export interface TenjinPlan {
  meta: {
    title: string;
    grossAreaSqm: number;
    levels: number;
    topZmm: number;
    podiumMM: { w: number; d: number };
    towerMM: { w: number; d: number };
  };
  steps: TenjinStep[];
  skipped: { what: string; why: string }[];
}

const M = TENJIN.mass;
const WALL_EXT = 400;   // mm podium/tower envelope
const SLAB = 350;       // mm floor slab
const COL = 800;        // mm square steel column
const ACC_Z0 = 0;       // Accelarium void bottom (F1 slab)
const ACC_Z1 = 16000;   // void top (F5 slab)

function pt(x: number, y: number, z: number): Pt { return { x, y, z } }

// rectangular shell segments for a plate at elevation z, height h
function shellRect(w: number, d: number, ox: number, oy: number, z: number, h: number) {
  return [
    { x1: ox, y1: oy, x2: ox + w, y2: oy },
    { x1: ox + w, y1: oy, x2: ox + w, y2: oy + d },
    { x1: ox + w, y1: oy + d, x2: ox, y2: oy + d },
    { x1: ox, y1: oy + d, x2: ox, y2: oy },
  ].map((s) => ({ category: 'OST_Walls', locationLine: { p0: pt(s.x1, s.y1, z), p1: pt(s.x2, s.y2, z) }, thickness: WALL_EXT, height: h, baseLevel: z, baseOffset: 0 }));
}

// slab boundary (mm) for a plate
function slabLoop(w: number, d: number, ox: number, oy: number, z: number) {
  return [
    seg(pt(ox, oy, z), pt(ox + w, oy, z)),
    seg(pt(ox + w, oy, z), pt(ox + w, oy + d, z)),
    seg(pt(ox + w, oy + d, z), pt(ox, oy + d, z)),
    seg(pt(ox, oy + d, z), pt(ox, oy, z)),
  ];
}
function seg(p0: Pt, p1: Pt) { return { p0, p1 } }

const CHUNK = 5;
function pushChunked(steps: TenjinStep[], id: string, label: string, phase: TenjinStep['phase'], tool: string, data: unknown[], detail: string) {
  for (let s = 0; s < data.length; s += CHUNK) {
    steps.push({
      id: id + '-' + s, label: label + ' (batch ' + (s / CHUNK + 1) + ')', phase, tool,
      args: { data: data.slice(s, s + CHUNK) } as { data: unknown[] },
      detail,
    });
  }
}

export function buildTenjinPlan(): TenjinPlan {
  const steps: TenjinStep[] = [];
  const skipped: { what: string; why: string }[] = [];
  const podium = M.podium, tower = M.tower;
  const levels = TENJIN.levels;

  // ---- datum: grid + 20 levels ----
  steps.push({
    id: 'grid', label: 'Structural grid (7 x 9 @ ' + (M.podium.w / 9 / 1000).toFixed(1) + ' m)', phase: 'datum', tool: 'create_grid',
    args: {
      xCount: 10, xSpacing: M.podium.d / 9, xStartLabel: 'A', xNamingStyle: 'alphabetic',
      yCount: 8, ySpacing: M.podium.w / 7, yStartLabel: '1', yNamingStyle: 'numeric',
      xExtentMin: 0, xExtentMax: M.podium.d, yExtentMin: 0, yExtentMax: M.podium.w,
      xStartPosition: 0, yStartPosition: 0, elevation: 0,
    },
    detail: 'covers podium 45 x 71 m; 10 x-lines @ ' + (M.podium.d / 9 / 1000).toFixed(1) + ' m, 8 y-lines @ ' + (M.podium.w / 7 / 1000).toFixed(1) + ' m',
  });

  steps.push({
    id: 'levels', label: '20 datum levels (B2 -6.6 m to F18 +68 m)', phase: 'datum', tool: 'create_level',
    args: { data: levels.map((lv) => ({
      name: lv.name, elevation: lv.z, description: 'Tenjin II - ' + lv.program,
      createFloorPlan: lv.z >= 0, createCeilingPlan: false,
    })) },
    detail: 'B2..F18, floor-to-floor ' + M.storeyH / 1000 + ' m; floor plans only above grade',
  });

  // ---- structure: slabs per level (podium plate B2..F5, tower plate F6..F18) ----
  const slabs: unknown[] = [];
  for (const lv of levels) {
    const isTower = lv.zone === 'tower';
    const w = isTower ? tower.w : podium.w, d = isTower ? tower.d : podium.d;
    const ox = isTower ? M.towerOffset.x : 0, oy = isTower ? M.towerOffset.y : 0;
    slabs.push({
      name: 'TJ Slab ' + lv.name, category: 'OST_Floors',
      boundary: { outerLoop: slabLoop(w, d, ox, oy, lv.z) },
      thickness: SLAB, baseLevel: lv.z, baseOffset: 0,
    });
  }
  pushChunked(steps, 'slabs', 'Floor slabs (podium B2-F5, tower F6-F18)', 'structure', 'create_surface_based_element', slabs,
    'podium 45 x 71 m plate; tower 42 x 58 m offset (' + M.towerOffset.x / 1000 + ', ' + M.towerOffset.y / 1000 + ' m) = street retreat');

    // ---- structure: columns at grid intersections (podium + tower) ----
  const cols: unknown[] = [];
  const addColRing = (w: number, d: number, ox: number, oy: number, z: number, nx: number, ny: number) => {
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        // perimeter + interior ring; skip duplicated corners by ring per level
        const x = ox + (w * i) / nx, y = oy + (d * j) / ny;
        // keep only perimeter + core zone to keep count manageable
        const onEdge = i === 0 || j === 0 || i === nx || j === ny;
        const inCore = Math.abs(i - nx / 2) <= 1 && Math.abs(j - ny / 2) <= 1;
        if (!onEdge && !inCore) continue;
        cols.push({
          name: 'TJ Column', category: 'OST_StructuralColumns', typeId: undefined,
          locationPoint: pt(x, y, z), width: COL, depth: COL, height: M.storeyH,
          baseLevel: z, baseOffset: 0,
        });
      }
    }
  };
  for (const lv of levels) {
    if (lv.z >= 68000) continue;
    if (lv.zone === 'tower') addColRing(tower.w, tower.d, M.towerOffset.x, M.towerOffset.y, lv.z, 4, 6);
    else addColRing(podium.w, podium.d, 0, 0, lv.z, 4, 7);
  }
  pushChunked(steps, 'columns', 'Structural columns (' + cols.length + ', steel 800 mm)', 'structure', 'create_point_based_element', cols,
    'perimeter + core ring per storey; steel composite per OMA structure');

  // ---- envelope: podium shell walls (pixelated base) ----
  const walls: unknown[] = [];
  // podium envelope per storey B2..F5 (7 storeys incl basements)
  for (const lv of levels) {
    if (lv.zone !== 'podium') continue;
    const h = lv.z < 0 ? M.basementH : M.storeyH;
    walls.push(...shellRect(podium.w, podium.d, 0, 0, lv.z, h));
    // pixelation: 2 m steps at the two SW podium corners on B1/F1/F2
    if (lv.name === 'TJ B1' || lv.name === 'TJ F1' || lv.name === 'TJ F2') {
      const px = M.pixelStep;
      walls.push({ category: 'OST_Walls', locationLine: { p0: pt(0, 0, lv.z), p1: pt(px * 3, 0, lv.z) }, thickness: WALL_EXT, height: h, baseLevel: lv.z, baseOffset: -px });
      walls.push({ category: 'OST_Walls', locationLine: { p0: pt(0, 0, lv.z), p1: pt(0, px * 3, lv.z) }, thickness: WALL_EXT, height: h, baseLevel: lv.z, baseOffset: -px });
    }
  }
  // tower envelope per storey F6..F18 (offset plate)
  for (const lv of levels) {
    if (lv.zone !== 'tower') continue;
    walls.push(...shellRect(tower.w, tower.d, M.towerOffset.x, M.towerOffset.y, lv.z, M.storeyH));
  }
  pushChunked(steps, 'walls', 'Shell walls (' + walls.length + ' segments, pixelated base)', 'envelope', 'create_line_based_element', walls,
    'podium 45 x 71 m + tower 42 x 58 m at offset (' + M.towerOffset.x / 1000 + ', ' + M.towerOffset.y / 1000 + ' m); 2 m pixel steps at base corners');

  // ---- interior: program rooms on key floors (enclosed by shell + core walls) ----
  const rooms: unknown[] = [];
  const roomDefs: Record<string, { name: string; x: number; y: number }[]> = {
    'TJ B2': [{ name: 'Gourmet Street', x: 0.5, y: 0.3 }, { name: 'BOH', x: 0.8, y: 0.8 }],
    'TJ B1': [{ name: 'Gourmet Street B1', x: 0.5, y: 0.3 }, { name: 'Lawson', x: 0.25, y: 0.7 }],
    'TJ F1': [{ name: 'Retail Concourse', x: 0.35, y: 0.35 }, { name: 'Starbucks Reserve', x: 0.75, y: 0.3 }, { name: 'Kafer ALPS KITCHEN', x: 0.5, y: 0.75 }],
    'TJ F2': [{ name: 'Business Lobby', x: 0.35, y: 0.35 }, { name: 'Junkudo F2', x: 0.7, y: 0.65 }],
    'TJ F3': [{ name: 'Junkudo F3', x: 0.4, y: 0.4 }, { name: 'Fukuoka Innovation Lab', x: 0.75, y: 0.7 }],
    'TJ F4': [{ name: 'Reboot! Open Studio', x: 0.5, y: 0.5 }],
    'TJ F5': [{ name: 'Reboot! Labs', x: 0.35, y: 0.35 }, { name: 'Accelarium Top Platform', x: 0.5, y: 0.5 }],
    'TJ F6': [{ name: 'Office Zone A', x: 0.35, y: 0.35 }, { name: 'Office Zone B', x: 0.7, y: 0.65 }],
    'TJ F12': [{ name: 'Office Zone A', x: 0.35, y: 0.35 }, { name: 'Office Zone B', x: 0.7, y: 0.65 }],
    'TJ F18': [{ name: 'Sky Office', x: 0.5, y: 0.5 }, { name: 'Roof Plant', x: 0.8, y: 0.8 }],
  };
  for (const lv of levels) {
    const defs = roomDefs[lv.name];
    if (!defs) continue;
    const isTower = lv.zone === 'tower';
    const w = isTower ? tower.w : podium.w, d = isTower ? tower.d : podium.d;
    const ox = isTower ? M.towerOffset.x : 0, oy = isTower ? M.towerOffset.y : 0;
    defs.forEach((r, k) => rooms.push({
      name: r.name, number: lv.name.replace('TJ ', '') + '-' + String(k + 1).padStart(2, '0'),
      location: pt(ox + w * r.x, oy + d * r.y, lv.z),
    }));
  }
  pushChunked(steps, 'rooms', 'Program rooms (' + rooms.length + ' across 10 key floors)', 'interior', 'create_room', rooms,
    'named per verified program stack; rooms need enclosure - core walls added in partitions phase');

  // ---- interior: core walls to enclose room zones (simple cross-partitions) ----
  const parts: unknown[] = [];
  for (const lv of levels) {
    if (!roomDefs[lv.name]) continue;
    const isTower = lv.zone === 'tower';
    const w = isTower ? tower.w : podium.w, d = isTower ? tower.d : podium.d;
    const ox = isTower ? M.towerOffset.x : 0, oy = isTower ? M.towerOffset.y : 0;
    const h = lv.z < 0 ? M.basementH : M.storeyH;
    // cross partition through center
    parts.push({ category: 'OST_Walls', locationLine: { p0: pt(ox + w / 2, oy, lv.z), p1: pt(ox + w / 2, oy + d, lv.z) }, thickness: 200, height: h, baseLevel: lv.z, baseOffset: 0 });
    parts.push({ category: 'OST_Walls', locationLine: { p0: pt(ox, oy + d / 2, lv.z), p1: pt(ox + w, oy + d / 2, lv.z) }, thickness: 200, height: h, baseLevel: lv.z, baseOffset: 0 });
  }
  pushChunked(steps, 'partitions', 'Zone partitions (' + parts.length + ' on room floors)', 'interior', 'create_line_based_element', parts,
    'cross partitions so create_room finds enclosed spaces');

  // ---- observe: model statistics ----
  steps.push({
    id: 'stats', label: 'Verify with analyze_model_statistics', phase: 'observe', tool: 'analyze_model_statistics',
    args: {},
    detail: 'counts levels / walls / floors / columns / rooms for evidence',
  });

  const skippedList = [
    { what: 'Accelarium slab voids (B2-F5 atrium)', why: 'toolset has no slab-opening operation; walls/slabs are solid - documented, not faked' },
    { what: 'Curtain-wall mullions / glazing types', why: 'no curtain-wall tool registered; default wall type used' },
    { what: 'Cascading planted platforms + escalators', why: 'beyond current toolset (no adaptive components / families)' },
    { what: 'Interior fit-out (wood, terrazzo, pin lighting)', why: 'no material assignment tool registered' },
  ];

  return {
    meta: {
      title: TENJIN.project.name + ' - OMA rebuild plan',
      grossAreaSqm: TENJIN.mass.grossAreaSqm,
      levels: levels.length,
      topZmm: 68000,
      podiumMM: { w: podium.w, d: podium.d },
      towerMM: { w: tower.w, d: tower.d },
    },
    steps,
    skipped: skippedList,
  };
}
