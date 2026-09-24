// Deterministic floor plan generator - turns a spatial program into a real
// schematic zoning plan (rectangular rooms placed on a floor footprint) with an
// SVG render and machine-readable layout. Pure TS, no LLM, works everywhere.
import type { RoomProgram } from './agentEngine';

export interface PlacedRoom {
  id: string;
  name: string;
  areaM2: number;   // requested net area
  placedM2: number; // actual area after fitting to the grid
  x: number;        // meters, origin top-left
  y: number;
  w: number;
  h: number;
}

export interface FloorPlanResult {
  floorIndex: number;       // 0-based
  floorCount: number;
  floorLabel: string;
  envelopeW: number;        // meters
  envelopeD: number;        // meters
  rooms: PlacedRoom[];
  unplaced: { name: string; areaM2: number }[];
  requestedM2: number;
  placedM2: number;
  utilization: number;      // placed rooms area / envelope area
  grew: boolean;            // envelope expanded beyond the massing estimate
  notes: string[];
}

const MIN_DIM = 1.6;
const CIRC = 1.18; // circulation/wall overhead on net area

function round1(n: number): number { return Math.round(n * 10) / 10; }
function round2(n: number): number { return Math.round(n * 100) / 100; }

// Preferred width/height aspect per room kind (wide rooms read left-to-right).
export function aspectOf(name: string): number {
  const n = name.toLowerCase();
  if (n.indexOf('corridor') >= 0 || n.indexOf('hall') >= 0) return 0.28;
  if (n.indexOf('garage') >= 0 || n.indexOf('parking') >= 0) return 1.25;
  if (n.indexOf('wc') >= 0 || n.indexOf('bath') >= 0 || n.indexOf('toilet') >= 0) return 0.85;
  if (n.indexOf('storage') >= 0 || n.indexOf('utility') >= 0) return 0.7;
  if (n.indexOf('kitchen') >= 0) return 1.15;
  if (n.indexOf('dining') >= 0) return 1.25;
  if (n.indexOf('living') >= 0 || n.indexOf('family') >= 0) return 1.4;
  if (n.indexOf('bedroom') >= 0 || n.indexOf('sleep') >= 0) return 1.05;
  if (n.indexOf('lobby') >= 0 || n.indexOf('foyer') >= 0) return 1.2;
  if (n.indexOf('meeting') >= 0 || n.indexOf('conference') >= 0) return 1.0;
  if (n.indexOf('office') >= 0 || n.indexOf('studio') >= 0) return 1.3;
  if (n.indexOf('classroom') >= 0 || n.indexOf('lab') >= 0) return 1.25;
  if (n.indexOf('warehouse') >= 0 || n.indexOf('storage') >= 0) return 1.45;
  if (n.indexOf('production') >= 0 || n.indexOf('workshop') >= 0 || n.indexOf('plant') >= 0) return 1.6;
  if (n.indexOf('loading') >= 0) return 1.5;
  return 1.15;
}

// Distribute a room type's instances across storeys (counts stay whole).
function instancesForFloor(room: RoomProgram, floorIndex: number, floorCount: number): number {
  if (room.count <= 1) {
    const n = room.name.toLowerCase();
    const perFloor = n.indexOf('corridor') >= 0 || n.indexOf('hall') >= 0 || n.indexOf('stair') >= 0 || n.indexOf('lift') >= 0;
    return perFloor ? 1 : floorIndex === 0 ? 1 : 0;
  }
  const base = Math.floor(room.count / floorCount);
  const extra = room.count - base * floorCount;
  return floorIndex < extra ? base + 1 : base;
}

function floorLabel(floorIndex: number): string {
  if (floorIndex === 0) return 'Ground floor';
  if (floorIndex === 1) return 'First floor';
  if (floorIndex === 2) return 'Second floor';
  const ord = (n: number) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return s[(v - 20) % 10] || s[v] || s[0]; };
  return (floorIndex + 1) + ord(floorIndex + 1) + ' floor';
}

export function floorLabelOf(floorIndex: number): string {
  return floorLabel(floorIndex);
}

export function planStorey(
  program: RoomProgram[],
  opts: { floorIndex: number; floorCount: number; envelopeW?: number; grossPerFloorM2?: number }
): FloorPlanResult {
  const { floorIndex, floorCount } = opts;
  const instances: { name: string; areaM2: number }[] = [];
  for (const room of program) {
    const n = instancesForFloor(room, floorIndex, floorCount);
    for (let i = 0; i < n; i++) instances.push({ name: room.name, areaM2: round1(room.areaM2) });
  }
  instances.sort(function (a, b) { return b.areaM2 - a.areaM2 || a.name.localeCompare(b.name); });
  const netRequested = instances.reduce(function (s2, r) { return s2 + r.areaM2; }, 0);

  const massingGross = opts.grossPerFloorM2 && opts.grossPerFloorM2 > 0 ? opts.grossPerFloorM2 : Math.max(netRequested * CIRC, 40);
  let massingW = opts.envelopeW && opts.envelopeW > 0 ? opts.envelopeW : Math.sqrt(massingGross);
  massingW = Math.max(4.5, Math.min(40, Math.round(massingW * 2) / 2));

  // Pack rooms at a given envelope width; depth grows row by row.
  const pack = function (w: number) {
    const rooms: PlacedRoom[] = [];
    let x = 0, y = 0, rowH = 0, id = 0;
    for (const inst of instances) {
      let rw = Math.sqrt(inst.areaM2 * aspectOf(inst.name));
      let rh = inst.areaM2 / rw;
      if (rw > w * 0.92) { rw = w * 0.92; rh = inst.areaM2 / rw; }
      rw = Math.max(MIN_DIM, rw); rh = Math.max(MIN_DIM, rh);
      if (rw > w) rw = w;
      if (x + rw > w + 0.01 && x > 0.01) { y += rowH; x = 0; rowH = 0; }
      rooms.push({ id: 'rm' + (id++), name: inst.name, areaM2: inst.areaM2, placedM2: round1(rw * rh), x: round2(x), y: round2(y), w: round2(rw), h: round2(rh) });
      x += rw + 0.25; rowH = Math.max(rowH, rh);
    }
    return { rooms: rooms, depth: Math.max(4, round2(y + rowH)) };
  };

  // Try a sweep of widths and keep the plate whose depth/width ratio is most
  // like a real floor plate (target ~1.15) so plans read square, not strip.
  const TARGET_ASPECT = 1.15;
  let bestW = massingW;
  let best: { rooms: PlacedRoom[]; depth: number } | null = null;
  let bestScore = Infinity;
  const lo = Math.max(4.5, Math.min(massingW, 6));
  const hi = Math.min(40, Math.max(massingW, 24));
  for (let w = lo; w <= hi; w += 0.5) {
    const r = pack(w);
    const aspect = r.depth / w;
    const score = Math.abs(aspect - TARGET_ASPECT) * 100 + (w * r.depth) / 10000;
    if (score < bestScore) { bestScore = score; best = r; bestW = w; }
  }
  const W = Math.round(bestW * 2) / 2;
  const packed = best ? pack(W) : pack(W);
  const rooms = packed.rooms;
  const D = packed.depth;
  const envelopeM2 = W * D;
  const placedM2 = round1(rooms.reduce(function (s2, r) { return s2 + r.placedM2; }, 0));
  const grew = envelopeM2 > massingGross * 1.25;
  const notes: string[] = [];
  notes.push('Schematic zoning plan from the spatial program - not construction drawings.');
  notes.push('Room areas are net; envelope includes circulation and wall allowance.');
  if (grew) notes.push('This floor carries ground-only spaces (garage, lobby, big living) so its plate exceeds the massing estimate of ' + Math.round(massingGross) + ' m2.');
  const slack = envelopeM2 - placedM2;
  if (slack > placedM2 * 0.9) notes.push('Large unallocated area on this floor - circulation and future flexibility; check the program mix.');
  return {
    floorIndex: floorIndex,
    floorCount: floorCount,
    floorLabel: floorLabel(floorIndex),
    envelopeW: W, envelopeD: D,
    rooms: rooms, unplaced: [],
    requestedM2: round1(netRequested),
    placedM2: placedM2,
    utilization: envelopeM2 > 0 ? Math.round((placedM2 / envelopeM2) * 100) : 0,
    grew: grew, notes: notes,
  };
}

export interface StoreyPlan { floorIndex: number; plan: FloorPlanResult; }

// Plan every storey of a building from one balanced program.
export function planBuilding(program: RoomProgram[], floors: number, opts?: { envelopeW?: number; grossPerFloorM2?: number }): StoreyPlan[] {
  const count = Math.max(1, floors);
  const out: StoreyPlan[] = [];
  for (let f = 0; f < count; f++) out.push({ floorIndex: f, plan: planStorey(program, { floorIndex: f, floorCount: count, envelopeW: opts?.envelopeW, grossPerFloorM2: opts?.grossPerFloorM2 }) });
  return out;
}


// ---- Rendering ----
const PALETTE = ['#dbeafe', '#dcfce7', '#fef3c7', '#fee2e2', '#ede9fe', '#cffafe', '#fce7f3', '#e0f2fe', '#fef9c3', '#e2e8f0'];
const EDGE = '#0f172a';

function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function escXml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildSvg(plan: FloorPlanResult, title: string): string {
  const m = 44;                    // px per meter
  const pad = 26;
  const W = plan.envelopeW, D = plan.envelopeD;
  const vbW = W * m + pad * 2;
  const vbH = D * m + pad * 2 + 30;
  const px = (v: number) => (v * m + pad).toFixed(1);
  const L: string[] = [];
  L.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vbW.toFixed(1) + ' ' + vbH.toFixed(1) + '" font-family="Segoe UI, system-ui, sans-serif">');
  L.push('<rect x="0" y="0" width="' + vbW.toFixed(1) + '" height="' + vbH.toFixed(1) + '" fill="#ffffff"/>');
  L.push('<text x="' + pad + '" y="18" font-size="13" font-weight="600" fill="' + EDGE + '">' + escXml(title) + '</text>');
  // envelope
  L.push('<rect x="' + px(0) + '" y="' + px(0) + '" width="' + (W * m).toFixed(1) + '" height="' + (D * m).toFixed(1) + '" fill="none" stroke="#334155" stroke-width="3"/>');
  for (const r of plan.rooms) {
    const x = px(r.x), y = px(r.y), w = (r.w * m).toFixed(1), h = (r.h * m).toFixed(1);
    L.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + colorFor(r.name) + '" stroke="#475569" stroke-width="1.1"/>');
    const cx = (r.x * m + pad + (r.w * m) / 2).toFixed(1);
    const name = r.name.length > 14 ? r.name.slice(0, 13) + '...' : r.name;
    L.push('<text x="' + cx + '" y="' + (r.y * m + pad + (r.h * m) / 2 - 2).toFixed(1) + '" font-size="10.5" font-weight="600" fill="#1e293b" text-anchor="middle">' + escXml(name) + '</text>');
    L.push('<text x="' + cx + '" y="' + (r.y * m + pad + (r.h * m) / 2 + 11).toFixed(1) + '" font-size="9.5" fill="#475569" text-anchor="middle">' + r.placedM2.toFixed(1) + ' m2</text>');
    if (r.w > 2.2 && r.h > 2.0) {
      L.push('<text x="' + (r.x * m + pad + 4).toFixed(1) + '" y="' + (r.y * m + pad + 10).toFixed(1) + '" font-size="8" fill="#64748b">' + r.w.toFixed(1) + ' x ' + r.h.toFixed(1) + ' m</text>');
    }
  }
  // dimension labels on envelope
  L.push('<text x="' + (pad + (W * m) / 2).toFixed(1) + '" y="' + (D * m + pad + 20).toFixed(1) + '" font-size="10" fill="#334155" text-anchor="middle">' + W.toFixed(1) + ' m</text>');
  L.push('<text x="' + (W * m + pad + 8).toFixed(1) + '" y="' + (D * m / 2 + pad).toFixed(1) + '" font-size="10" fill="#334155" text-anchor="middle" transform="rotate(90 ' + (W * m + pad + 8).toFixed(1) + ' ' + (D * m / 2 + pad).toFixed(1) + ')">' + D.toFixed(1) + ' m</text>');
  L.push('</svg>');
  return L.join(String.fromCharCode(10));
}

export interface FloorPlanExport {
  meta: { title: string; generatedAt: string; envelopeW: number; envelopeD: number; utilizationPct: number };
  floors: { floorIndex: number; label: string; rooms: { name: string; areaM2: number; x: number; y: number; w: number; h: number }[] }[];
}

export function buildJson(plans: StoreyPlan[], title: string): FloorPlanExport {
  return {
    meta: { title, generatedAt: new Date().toISOString(), envelopeW: plans[0].plan.envelopeW, envelopeD: plans[0].plan.envelopeD, utilizationPct: plans[0].plan.utilization },
    floors: plans.map(function (sp) {
      return {
        floorIndex: sp.floorIndex,
        label: sp.plan.floorLabel,
        rooms: sp.plan.rooms.map(function (r) { return { name: r.name, areaM2: r.placedM2, x: r.x, y: r.y, w: r.w, h: r.h }; }),
      };
    }),
  };
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
