// plan.js — design concept → chunked Revit MCP command plan.
// All payloads in millimeters (verified against mcp-servers-for-revit schemas).
// Commands are batched ≤ CHUNK (5) items per call: heavy batches previously
// hit the bridge's 2-minute per-command timeout; this is the proven-safe size.
'use strict';

const CHUNK = 5;
const FLOOR_H = 3200;   // mm storey height
const WALL_EXT = 300;   // mm exterior wall thickness
const WALL_INT = 120;   // mm partition thickness
const SLAB = 250;       // mm slab thickness

function pt(x, y, z) { return { x, y, z }; }
function seg(p0, p1) { return { p0, p1 }; }
function mm(v) { return Math.round(v * 1000); }

const ROOM_FA = {
  living: 'نشیمن', kitchen: 'آشپزخانه', dining: 'ناهارخوری', bedroom: 'خواب',
  guestroom: 'اتاق مهمان', bathroom: 'سرویس', office: 'دفتر', conference: 'جلسات',
  examroom: 'معاینه', pharmacy: 'داروخانه', classroom: 'کلاس', hall: 'سالن',
  garage: 'گاراژ', storage: 'انباری', lobby: 'لابی', guest: 'مهمان', gym: 'باشگاه',
  pool: 'استخر', balcony: 'تراس', laundry: 'لباسشویی', prayer: 'نمازخانه',
  cafe: 'کافه', restaurant: 'رستوران', workshop: 'کارگاه', corridor: 'راهرو',
  stair: 'پله', core: 'هسته', library: 'کتابخانه',
};

// Axis-aligned rectangle of a packed room (meters) → 4 corner points at level z (mm).
function rectMM(r, z) {
  return {
    p0: pt(mm(r.x), mm(r.y), z),
    p1: pt(mm(r.x + r.w), mm(r.y), z),
    p2: pt(mm(r.x + r.w), mm(r.y + r.h), z),
    p3: pt(mm(r.x), mm(r.y + r.h), z),
  };
}

// Vertical wall segment between two points at base z.
function wall(p0, p1, z, thickness, height) {
  return { category: 'OST_Walls', locationLine: { p0, p1 }, thickness, height, baseLevel: z, baseOffset: 0 };
}

function buildPlan(concept, opts = {}) {
  const steps = [];
  const W = mm(concept.envelope.w), L = mm(concept.envelope.d);
  const floors = concept.floorsCount;
  const levelMM = Array.from({ length: floors }, (_, i) => i * FLOOR_H);
  const H = floors * FLOOR_H;
  const src = (opts.source || 'DAEDALUS prompt design').slice(0, 30);

  // 0 — structural grid (flat create_grid schema: counts + spacings + extents)
  const gx = Math.max(2, Math.round(concept.envelope.w / 5.4));
  const gy = Math.max(2, Math.round(concept.envelope.d / 5.4));
  steps.push({
    id: 'grid', label: `Create grid (${gx + gy} references)`,
    phase: 'grid', tool: 'create_grid',
    args: {
      xCount: gx, xSpacing: Math.round(W / (gx - 1)), xNamingStyle: 'alphabetic',
      yCount: gy, ySpacing: Math.round(L / (gy - 1)), yNamingStyle: 'numeric',
      xExtentMin: 0, xExtentMax: L,   // horizontal lines run along X, full depth
      yExtentMin: 0, yExtentMax: W,   // vertical lines run along Y, full width
      elevation: 0,
    },
    detail: `Grid ${gx}×${gy} spanning ${concept.envelope.w} × ${concept.envelope.d} m`,
  });

  // 1 — levels: one per storey (roof datum = top of last storey via slab)
  steps.push({
    id: 'levels', label: `Create ${floors} levels (0 → ${(floors - 1) * FLOOR_H / 1000} m)`,
    phase: 'grid', tool: 'create_level',
    args: { data: levelMM.map((el, i) => ({
      name: 'DA ' + (i === 0 ? 'Ground' : 'L' + i),
      elevation: el,
      description: src,
      createFloorPlan: true, createCeilingPlan: false,
    })) },
    detail: `Storey height ${FLOOR_H / 1000} m`,
  });

  // 2 — slabs: one per level (roof at H)
  const slabZ = [...levelMM, H];
  for (let s = 0; s < slabZ.length; s += CHUNK) {
    steps.push({
      id: 'slabs-' + s, label: `Create slabs (batch ${s / CHUNK + 1})`,
      phase: 'envelope', tool: 'create_surface_based_element',
      args: { data: slabZ.slice(s, s + CHUNK).map((z, k) => ({
        name: src + ' Slab ' + (s + k),
        category: 'OST_Floors',
        boundary: { outerLoop: [
          seg(pt(0, 0, z), pt(W, 0, z)), seg(pt(W, 0, z), pt(W, L, z)),
          seg(pt(W, L, z), pt(0, L, z)), seg(pt(0, L, z), pt(0, 0, z)),
        ] },
        thickness: SLAB, baseLevel: z, baseOffset: 0,
      })) },
      detail: `${SLAB} mm RC slab per level incl. roof`,
    });
  }

  // 3 — walls: shell per floor + interior partitions on real room edges
  for (let f = 0; f < floors; f++) {
    const z = levelMM[f];
    const shell = [
      wall(pt(0, 0, z), pt(W, 0, z), z, WALL_EXT, FLOOR_H),
      wall(pt(W, 0, z), pt(W, L, z), z, WALL_EXT, FLOOR_H),
      wall(pt(W, L, z), pt(0, L, z), z, WALL_EXT, FLOOR_H),
      wall(pt(0, L, z), pt(0, 0, z), z, WALL_EXT, FLOOR_H),
    ];
    steps.push({
      id: `shell-${f}`, label: `Create shell walls — L${f} (4 segments)`,
      phase: 'envelope', tool: 'create_line_based_element',
      args: { data: shell },
      detail: `Storey ${f + 1}/${floors}: exterior ${WALL_EXT} mm`,
    });

    // Interior partitions: dedupe room-edge segments (shared edges once).
    const rooms = concept.floors[f].rooms.filter(r => r.key !== 'corridor' && r.key !== 'pool');
    const edges = new Map();
    for (const r of rooms) {
      const q = rectMM(r, z);
      const segs = [
        [q.p0, q.p1], [q.p1, q.p2], [q.p2, q.p3], [q.p3, q.p0],
      ];
      for (const [a, b] of segs) {
        const key = a.x < b.x || (a.x === b.x && a.y <= b.y)
          ? `${a.x},${a.y}|${b.x},${b.y}` : `${b.x},${b.y}|${a.x},${a.y}`;
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    // Deduplicate: key edges (count==1) + shared edges drawn once (count>=2).
    const parts = [];
    for (const [key, cnt] of edges) {
      const [a, b] = key.split('|').map(s => { const [x, y] = s.split(',').map(Number); return pt(x, y, z); });
      // length filter: skip slivers < 800 mm
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 800) continue;
      // Only draw edges that touch another room edge or corridor — edge count >= 2
      // means shared; count == 1 edges lie on the shell line already (packed flush).
      if (cnt === 1) {
        // flush-to-shell edges: skip if collinear with envelope boundary
        const onShell = (a.x === 0 && b.x === 0) || (a.x === W && b.x === W) || (a.y === 0 && b.y === 0) || (a.y === L && b.y === L);
        if (onShell) continue;
        parts.push(wall(a, b, z, WALL_INT, FLOOR_H));
      } else {
        parts.push(wall(a, b, z, WALL_INT, FLOOR_H));
      }
    }
    for (let s = 0; s < parts.length; s += CHUNK) {
      steps.push({
        id: `parts-${f}-${s}`, label: `Partitions L${f} (batch ${s / CHUNK + 1}, ${Math.min(CHUNK, parts.length - s)} each)`,
        phase: 'interior', tool: 'create_line_based_element',
        args: { data: parts.slice(s, s + CHUNK) },
        detail: `Room-boundary partitions on level ${f}`,
      });
    }

    // Rooms (chunked)
    const rms = concept.floors[f].rooms.map((r, i) => ({
      name: (ROOM_FA[r.key] || r.key) + (i > 0 ? ' ' + (i + 1) : ''),
      number: `${f + 1}0${i + 1}`,
      location: pt(mm(r.x + r.w / 2), mm(r.y + r.h / 2), z),
    }));
    for (let s = 0; s < rms.length; s += CHUNK) {
      steps.push({
        id: `rooms-${f}-${s}`, label: `Rooms L${f} (batch ${s / CHUNK + 1})`,
        phase: 'rooms', tool: 'create_room',
        args: { data: rms.slice(s, s + CHUNK) },
        detail: `Named program spaces on level ${f}`,
      });
    }

    // Doors: one per enclosed room, on the edge nearest the corridor
    // (host wall auto-detected by the plugin; 900x2100 leaf, mm).
    const allRooms = concept.floors[f].rooms;
    const corridor = allRooms.find(r => r.key === 'corridor');
    const doors = [];
    for (const r of allRooms) {
      if (r.key === 'corridor' || r.key === 'pool') continue;
      let py;
      if (corridor) {
        const cc = corridor.y + corridor.h / 2;
        py = cc < r.y + r.h / 2 ? r.y + 0.3 : r.y + r.h - 0.3; // edge nearest corridor, inset 300 mm
      } else {
        py = r.y + 0.3;
      }
      doors.push({
        name: 'Door', category: 'OST_Doors',
        locationPoint: pt(mm(r.x + r.w / 2), mm(py), z),
        width: 900, height: 2100,
        baseLevel: z, baseOffset: 0,
      });
    }
    for (let s = 0; s < doors.length; s += CHUNK) {
      steps.push({
        id: `doors-${f}-${s}`, label: `Doors L${f} (batch ${s / CHUNK + 1})`,
        phase: 'interior', tool: 'create_point_based_element',
        args: { data: doors.slice(s, s + CHUNK) },
        detail: `900x2100 leaf per enclosed room; host auto-detected`,
      });
    }

    // Windows: on shell-facing room edges, density set by facade openness.
    const openRatio = concept.facade.wallOpen;
    if (openRatio >= 0.3) {
      const windows = [];
      const Wm = concept.envelope.w, Dm = concept.envelope.d;
      for (const r of allRooms) {
        if (r.key === 'corridor') continue;
        const edges = [];
        if (Math.abs(r.x) < 0.01) edges.push({ x: r.x + 0.3, y: r.y + r.h / 2, len: r.h });
        if (Math.abs(r.x + r.w - Wm) < 0.01) edges.push({ x: r.x + r.w - 0.3, y: r.y + r.h / 2, len: r.h });
        if (Math.abs(r.y) < 0.01) edges.push({ x: r.x + r.w / 2, y: r.y + 0.3, len: r.w });
        if (Math.abs(r.y + r.h - Dm) < 0.01) edges.push({ x: r.x + r.w / 2, y: r.y + r.h - 0.3, len: r.w });
        for (const e of edges) {
          const n = Math.min(3, Math.max(1, Math.floor(e.len / 3.5)));
          for (let k = 0; k < n; k++) {
            const t = (k + 1) / (n + 1);
            const along = e.len * t;
            const isXEdge = Math.abs(e.x - (r.x + 0.3)) < 0.01 || Math.abs(e.x - (r.x + r.w - 0.3)) < 0.01;
            windows.push({
              name: 'Window', category: 'OST_Windows',
              locationPoint: pt(mm(isXEdge ? e.x : r.x + along), mm(isXEdge ? r.y + along : e.y), z),
              width: Math.min(1800, Math.round(e.len / (n + 1) * 1000)), height: 1400,
              baseLevel: z, baseOffset: 900,
            });
          }
        }
      }
      for (let s = 0; s < windows.length; s += CHUNK) {
        steps.push({
          id: `windows-${f}-${s}`, label: `Windows L${f} (batch ${s / CHUNK + 1})`,
          phase: 'envelope', tool: 'create_point_based_element',
          args: { data: windows.slice(s, s + CHUNK) },
          detail: `Facade '${concept.facade.key}' openness ${Math.round(openRatio * 100)}% — 1400 mm sill 900`,
        });
      }
    }
  }

  // 4 — observation
  steps.push({
    id: 'observe', label: 'Read model statistics', phase: 'observe',
    tool: 'analyze_model_statistics', args: {},
    detail: 'Verify walls, slabs and rooms landed in the model',
  });

  return { steps, meta: { envelopeM: { w: concept.envelope.w, d: concept.envelope.d }, floors, floorHeightM: FLOOR_H / 1000, totalSteps: steps.length } };
}

module.exports = { buildPlan, CHUNK, FLOOR_H, WALL_EXT, WALL_INT, SLAB };
