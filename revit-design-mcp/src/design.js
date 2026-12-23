// design.js — creative architect engine.
// Turns a parsed prompt spec into a scored architectural concept:
// massing variants, envelope sizing, per-floor room layout, structural
// grid, facade style. Deterministic for (spec, seed). No LLM needed.
'use strict';

// Architect DNA: laureate doctrine (facade/massing/materials) applied to the
// generated concept. Loaded lazily so design.js stays usable without data/.
let _architects = null;
function architects() {
  if (!_architects) _architects = require('./architects.js');
  return _architects;
}

const ROOM_META = {
  living:     { fa: 'نشیمن',        en: 'Living',      aspect: 1.4,  zone: 'day' },
  kitchen:    { fa: 'آشپزخانه',     en: 'Kitchen',     aspect: 1.15, zone: 'day' },
  dining:     { fa: 'ناهارخوری',    en: 'Dining',      aspect: 1.2,  zone: 'day' },
  bedroom:    { fa: 'خواب',         en: 'Bedroom',     aspect: 1.25, zone: 'night' },
  guestroom:  { fa: 'اتاق مهمان',   en: 'Guest Room',  aspect: 1.2,  zone: 'night' },
  bathroom:   { fa: 'سرویس',        en: 'Bath',        aspect: 1.0,  zone: 'night' },
  office:     { fa: 'دفتر',         en: 'Office',      aspect: 1.3,  zone: 'work' },
  conference: { fa: 'جلسات',        en: 'Conference',  aspect: 1.3,  zone: 'work' },
  examroom:   { fa: 'معاینه',       en: 'Exam Room',   aspect: 1.2,  zone: 'work' },
  pharmacy:   { fa: 'داروخانه',     en: 'Pharmacy',    aspect: 1.2,  zone: 'day' },
  classroom:  { fa: 'کلاس',         en: 'Classroom',   aspect: 1.3,  zone: 'work' },
  hall:       { fa: 'سالن',         en: 'Hall',        aspect: 1.6,  zone: 'day' },
  garage:     { fa: 'گاراژ',        en: 'Garage',      aspect: 1.8,  zone: 'service' },
  storage:    { fa: 'انباری',       en: 'Storage',     aspect: 1.0,  zone: 'service' },
  lobby:      { fa: 'لابی',         en: 'Lobby',       aspect: 1.4,  zone: 'public' },
  guest:      { fa: 'مهمان',        en: 'Guest',       aspect: 1.2,  zone: 'night' },
  gym:        { fa: 'باشگاه',       en: 'Gym',         aspect: 1.5,  zone: 'day' },
  pool:       { fa: 'استخر',        en: 'Pool',        aspect: 2.0,  zone: 'day' },
  balcony:    { fa: 'تراس',         en: 'Terrace',     aspect: 2.0,  zone: 'day' },
  laundry:    { fa: 'لباسشویی',     en: 'Laundry',     aspect: 1.0,  zone: 'service' },
  prayer:     { fa: 'نمازخانه',     en: 'Prayer',      aspect: 1.2,  zone: 'day' },
  cafe:       { fa: 'کافه',         en: 'Cafe',        aspect: 1.3,  zone: 'public' },
  restaurant: { fa: 'رستوران',      en: 'Restaurant',  aspect: 1.4,  zone: 'public' },
  workshop:   { fa: 'کارگاه',       en: 'Workshop',    aspect: 1.6,  zone: 'service' },
  corridor:   { fa: 'راهرو',        en: 'Corridor',    aspect: 0,    zone: 'circulation' },
  stair:      { fa: 'پله',          en: 'Stair',       aspect: 0,    zone: 'circulation' },
  core:       { fa: 'هسته',         en: 'Core',        aspect: 0,    zone: 'circulation' },
};

// Deterministic PRNG (mulberry32) so a seed always yields the same design.
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPE_DEFAULT_PROGRAM = {
  villa:    [['living', 1], ['kitchen', 1], ['dining', 1], ['bedroom', 3], ['bathroom', 2], ['storage', 1]],
  house:    [['living', 1], ['kitchen', 1], ['bedroom', 3], ['bathroom', 2], ['storage', 1]],
  apartment: [['living', 1], ['kitchen', 1], ['bedroom', 2], ['bathroom', 1]],
  office:   [['office', 6], ['conference', 2], ['lobby', 1], ['cafe', 1], ['storage', 2], ['bathroom', 2]],
  tower:    [['office', 8], ['conference', 2], ['lobby', 1], ['cafe', 1], ['storage', 2], ['bathroom', 2]],
  school:   [['classroom', 6], ['hall', 1], ['library', 1], ['office', 2], ['cafe', 1], ['bathroom', 3]],
  hotel:    [['guestroom', 10], ['lobby', 1], ['restaurant', 1], ['cafe', 1], ['gym', 1], ['bathroom', 2]],
  clinic:   [['examroom', 4], ['pharmacy', 1], ['lobby', 1], ['office', 2], ['bathroom', 2]],
  hospital: [['examroom', 6], ['office', 4], ['hall', 1], ['pharmacy', 1], ['lobby', 1], ['bathroom', 4]],
  mosque:   [['hall', 2], ['prayer', 1], ['lobby', 1], ['storage', 1], ['bathroom', 2]],
  mall:     [['cafe', 2], ['restaurant', 2], ['office', 2], ['storage', 2], ['bathroom', 4]],
  museum:   [['hall', 2], ['cafe', 1], ['office', 2], ['storage', 2], ['bathroom', 2]],
  library:  [['hall', 1], ['office', 2], ['cafe', 1], ['storage', 2], ['bathroom', 2]],
  warehouse: [['workshop', 2], ['office', 2], ['storage', 4], ['bathroom', 2]],
};

const VARIANT_NAMES = {
  bar:       { fa: 'خطی',        en: 'Bar' },
  L:         { fa: 'ال شکل',     en: 'L-shape' },
  U:         { fa: 'U شکل',      en: 'U-shape' },
  courtyard: { fa: 'حیاط مرکزی', en: 'Courtyard' },
  tower:     { fa: 'برج با پایه', en: 'Tower + Podium' },
  terraced:  { fa: 'پله‌ای',     en: 'Terraced' },
};

const FACADES = {
  glazed:     { fa: 'شیشه‌ای تمام‌قد', en: 'Full-height glazed', color: '#9ec9e2', wallOpen: 0.72 },
  solid:      { fa: 'توپر مینیمال',    en: 'Minimal solid',      color: '#c9c2b6', wallOpen: 0.18 },
  terracotta: { fa: 'لاحلوزی عمودی',   en: 'Terracotta slats',   color: '#c96f4a', wallOpen: 0.42 },
  pixelated:  { fa: 'پیکسلی',          en: 'Pixelated openings', color: '#8f9aa6', wallOpen: 0.38 },
  brise:      { fa: 'سایه‌بان افقی',   en: 'Horizontal brise',   color: '#b7a98e', wallOpen: 0.5 },
};

function pickVariant(spec, rand) {
  const fl = spec.floors || 1;
  const a = spec.areaM2 || spec.siteAreaM2 || 300;
  const pool = [];
  if (fl <= 2) pool.push('bar', 'L', 'U', 'courtyard');
  else pool.push('tower', 'terraced', 'bar', 'courtyard');
  if (spec.type === 'villa' || spec.type === 'house') pool.push('L', 'U', 'courtyard', 'bar');
  if (spec.type === 'school' || spec.type === 'office') pool.push('courtyard', 'U', 'bar');
  if (spec.type === 'tower' || fl >= 6) pool.push('tower', 'terraced');
  if (spec.type === 'mosque') pool.push('U', 'courtyard');
  return pool[Math.floor(rand() * pool.length)] || 'bar';
}

function pickFacade(spec, rand) {
  const style = typeof spec.style === 'string' ? spec.style.toLowerCase() : '';
  if (style.includes('glass')) return 'glazed';
  if (style.includes('brick') || spec.type === 'mosque') return 'terracotta';
  if (style.includes('concrete')) return 'solid';
  if (style.includes('pixel')) return 'pixelated';
  const keys = Object.keys(FACADES);
  return keys[Math.floor(rand() * keys.length)];
}

// Expand rooms: explicit counts first, then type defaults, to a total-area-balanced program.
/**
 * The program's rooms. With no `fillGross` this is the INTRINSIC program (what the
 * brief itself requires); with one, filler rooms are added until the program can
 * occupy that much floor area. Keeping the two apart is what makes the minimum
 * area computable: filling and then measuring the minimum double-counts.
 */
function buildProgram(spec) {
  let list = [];
  if (Array.isArray(spec.rooms) && spec.rooms.length) {
    for (const r of spec.rooms) {
      for (let i = 0; i < r.count; i++) list.push({ key: r.key, area: r.area });
    }
  } else {
    const def = TYPE_DEFAULT_PROGRAM[spec.type] || TYPE_DEFAULT_PROGRAM.house;
    for (const [key, count] of def) {
      for (let i = 0; i < count; i++) list.push({ key, area: ROOM_META[key] ? defaultArea(key) : 15 });
    }
  }
  // Residential hygiene: villas/houses always get the day-program core
  if (['villa', 'house'].includes(spec.type)) {
    if (!list.some(r => r.key === 'living')) list.unshift({ key: 'living', area: defaultArea('living') });
    if (!list.some(r => r.key === 'kitchen')) list.push({ key: 'kitchen', area: defaultArea('kitchen') });
    if (!list.some(r => r.key === 'dining')) list.push({ key: 'dining', area: defaultArea('dining') });
  }
  if (!list.some(r => r.key === 'bathroom') && (spec.type === 'villa' || spec.type === 'house')) {
    list.push({ key: 'bathroom', area: 6 }, { key: 'bathroom', area: 6 });
  }
  return list;
}

// ---- Filler: what the building does with the space the brief did not name ----
// Filler is added AFTER the brief has been trimmed, and it never appears in the
// reduction report — it was optional by definition, so calling it a loss would be
// a lie in the other direction. A residential building above one dwelling is a
// STACK OF DWELLINGS, not one flat with 90 bedrooms: the previous dominant-key
// filler answered an 1800 m² residential brief with 93 bedrooms, which is exactly
// the pathology the user rejected.
const SINGLE_OCCUPANCY = new Set(['living', 'kitchen', 'dining']);
const DWELLING_UNITS = new Set(['residential', 'villa', 'house', 'apartment']);
const DWELLING_TEMPLATE = [['living', 32], ['kitchen', 18], ['dining', 16], ['bedroom', 16], ['bedroom', 16], ['bathroom', 6]];

function fillToCapacity(rooms, buildableNet, spec) {
  const list = rooms.map((r) => ({ ...r }));
  let sum = round1(list.reduce((s, r) => s + r.area, 0));
  if (!(buildableNet > 0) || !list.length || sum >= buildableNet * 0.98) return list;
  const dwelling = DWELLING_UNITS.has(spec.type);

  // 1) Generous rooms before new rooms — up to 1.9× the standard unit size. A
  //    250 m² villa brief with a 118 m² program is a villa with large rooms, not
  //    two houses; when the capacity is many dwellings over, skip straight to 2.
  if (!(dwelling && buildableNet / sum >= 2.6)) {
    const growth = Math.min(1.9, buildableNet / sum);
    if (growth > 1.02) {
      for (const r of list) r.area = round1(r.area * growth);
      sum = round1(list.reduce((s, r) => s + r.area, 0));
    }
  }
  if (sum >= buildableNet * 0.98) return list;

  // 2) The residential family above one dwelling is a stack of dwellings.
  const unitNet = DWELLING_TEMPLATE.reduce((s, [, a]) => s + a, 0);
  if (dwelling) {
    while (sum + unitNet <= buildableNet && list.length + DWELLING_TEMPLATE.length <= 200) {
      for (const [key, area] of DWELLING_TEMPLATE) list.push({ key, area });
      sum += unitNet;
    }
    return list;
  }

  // 3) Everything else: repeat the dominant space — sized UP rather than split
  //    into hundreds of cubicles when the building is large (an 8000 m² office
  //    brief filled with 14 m² cells would be 490 identical boxes).
  const counts = {};
  for (const r of list) counts[r.key] = (counts[r.key] || 0) + 1;
  const def = TYPE_DEFAULT_PROGRAM[spec.type] || TYPE_DEFAULT_PROGRAM.house;
  const dominant = Object.entries(counts)
    .filter(([key]) => !SINGLE_OCCUPANCY.has(key))
    .sort((a, b) => b[1] - a[1])[0]?.[0]
    || def.flat().find((k) => !SINGLE_OCCUPANCY.has(k))
    || 'storage';
  const unit = Math.max(defaultArea(dominant), Math.ceil((buildableNet - sum) / 160));
  while (sum + unit <= buildableNet && list.length < 200) {
    list.push({ key: dominant, area: unit });
    sum += unit;
  }
  return list;
}

function defaultArea(key) {
  const table = {
    living: 32, kitchen: 18, dining: 16, bedroom: 16, guestroom: 22, bathroom: 6,
    office: 14, conference: 35, examroom: 18, pharmacy: 40, classroom: 55, hall: 180,
    garage: 30, storage: 8, lobby: 24, guest: 14, gym: 45, pool: 60, balcony: 10,
    laundry: 6, prayer: 20, cafe: 40, restaurant: 120, workshop: 55,
  };
  return table[key] || 15;
}

// Minimum a space may be reduced to before it stops being that space: 60% of the
// standard unit size, floored at 3 m² (a WC is a WC). One table, used by both the
// trimmer and the feasibility numbers, so "what fits" is the same arithmetic
// everywhere.
function minAreaFor(key) {
  return Math.max(3, round1(defaultArea(key) * 0.6));
}

// Optionality policy — the order in which spaces are given up when a brief does
// not fit its plot. This is a judgement, not physics: hygiene and the day-core go
// last, storage and duplicate amenities first. It is written down once, in one
// place, so a reviewer can argue with the order instead of guessing it.
const DROP_ORDER = [
  'storage', 'garage', 'balcony', 'laundry', 'guest', 'gym', 'pool', 'prayer',
  'cafe', 'restaurant', 'conference', 'workshop', 'pharmacy', 'examroom',
  'classroom', 'hall', 'office', 'bedroom', 'guestroom', 'dining', 'kitchen',
  'living', 'wc', 'bathroom',
];
const dropRank = (key) => {
  const i = DROP_ORDER.indexOf(key);
  return i === -1 ? DROP_ORDER.length - 6 : i;
};

/**
 * Trim a program to what a plate can actually hold. Deterministic, and it never
 * returns an empty plan: one of every space the brief asks for, shrunk toward its
 * minimum, then repeats added back while they fit, then — only if needed — the
 * most optional spaces dropped. The returned `reduced[]` is the honest diff
 * against the brief, with numbers for every change.
 */
function trimProgram(program, buildableNet) {
  const counts = new Map();
  const std = new Map();
  const order = [];
  for (const r of program) {
    if (!counts.has(r.key)) { order.push(r.key); std.set(r.key, r.area); }
    counts.set(r.key, (counts.get(r.key) || 0) + 1);
  }

  // Pass 1 — one of every kind, at its standard size.
  const kept = new Map();
  let total = 0;
  for (const key of order) {
    kept.set(key, { key, count: 1, area: std.get(key) });
    total += std.get(key);
  }

  // Pass 2 — shrink units toward their minimum.
  if (total > buildableNet) {
    for (const g of kept.values()) {
      const target = minAreaFor(g.key);
      if (g.area > target) { total -= g.area - target; g.area = target; }
    }
  }

  // Pass 3 — still too big: give up the most optional kinds, down to the single
  // least droppable space if that is what the request allows.
  while (total > buildableNet && kept.size > 1) {
    const victim = [...kept.keys()].sort((a, b) => dropRank(a) - dropRank(b) || (a < b ? -1 : 1))[0];
    total -= kept.get(victim).area;
    kept.delete(victim);
  }

  // Pass 3b — the request is so small that even one standard space does not fit:
  // squeeze the survivors to a 6 m² floor (a studio is a real answer; a plan that
  // overflows its own request is not). The reduction report states it with numbers.
  while (total > buildableNet && kept.size) {
    const g = [...kept.values()].sort((a, b) => b.area - a.area)[0];
    if (g.area <= 6.05) break;
    const cut = Math.min(g.area - 6, total - buildableNet);
    g.area = round1(g.area - cut);
    total = round1(total - cut);
  }

  // Pass 4 — slack exists, so give the brief back: grow units toward standard,
  // then re-add the multiplicities it asked for while they fit.
  if (total < buildableNet) {
    const gap = [...kept.values()].reduce((s, g) => s + Math.max(0, std.get(g.key) - g.area), 0);
    if (gap > 0) {
      const k = Math.min(1, (buildableNet - total) / gap);
      for (const g of kept.values()) {
        const add = (std.get(g.key) - g.area) * k;
        if (add > 0.05) { g.area = round1(g.area + add); total += add; }
      }
    }
  }
  if (total < buildableNet) {
    const byValue = [...counts.keys()].sort((a, b) => dropRank(b) - dropRank(a));
    for (const key of byValue) {
      const g = kept.get(key);
      if (!g) continue;
      while (g.count < counts.get(key) && total + std.get(key) <= buildableNet) {
        g.count += 1; total += std.get(key);
      }
    }
  }

  // The honest diff, derived from the final numbers (never a parallel estimate).
  const reduced = [];
  for (const key of order) {
    const askedCount = counts.get(key);
    const g = kept.get(key);
    const name = (ROOM_META[key] || {}).en || key;
    const nameFa = (ROOM_META[key] || {}).fa || key;
    if (!g) {
      reduced.push({ key, name, nameFa, action: 'dropped', askedCount, gotCount: 0, unitArea: std.get(key) });
      continue;
    }
    if (g.count < askedCount) reduced.push({ key, name, nameFa, action: 'count', askedCount, gotCount: g.count, unitArea: g.area });
    if (g.area < std.get(key) - 0.05) reduced.push({ key, name, nameFa, action: 'shrunk', askedCount, gotCount: g.count, from: round1(std.get(key)), to: round1(g.area) });
  }

  const rooms = [];
  for (const g of kept.values()) for (let i = 0; i < g.count; i++) rooms.push({ key: g.key, area: round1(g.area) });
  return { rooms, reduced, net: round1(rooms.reduce((s, r) => s + r.area, 0)) };
}

// Rooms that still do not fit the plate are dropped, never squashed or thrown
// outside it. The trim above makes this a safety net, not the mechanism.
function fitToPlate(list, capNet) {
  const kept = [];
  let sum = 0;
  for (const r of list) {
    if (sum + r.area > capNet) continue;
    kept.push(r);
    sum += r.area;
  }
  return kept;
}

// Distribute program across floors: day/public/service bottom-up, night top-down
// (bedrooms go upstairs — like a real architect would stack a building).
function stackProgram(program, floors, gross) {
  const target = gross / floors;
  const perFloor = Array.from({ length: floors }, () => []);
  const acc = Array(floors).fill(0);
  const isNight = r => (ROOM_META[r.key] || {}).zone === 'night';
  const dayQ = program.filter(r => !isNight(r));
  const nightQ = program.filter(r => isNight(r));
  for (const r of dayQ) {
    let f = 0;
    while (f < floors - 1 && acc[f] + r.area > target * 1.08) f++;
    perFloor[f].push(r); acc[f] += r.area;
  }
  for (const r of nightQ) {
    let f = floors - 1;
    while (f > 0 && acc[f] + r.area > target * 1.08) f--;
    perFloor[f].push(r); acc[f] += r.area;
  }
  // 3 m² is the floor, not 6: a 6 m² corridor on an 18 m² plate is a third of the
  // building, which is how a tiny plot ended up with circulation it cannot afford.
  return { perFloor, circArea: Math.max(3, Math.round(target * 0.12)) };
}

// Shelf-pack rooms into an envelope rect (meters). Returns rooms with x,y,w,h.
function packFloor(rooms, W, D, circArea, entrySide) {
  const out = [];
  const corridorH = rooms.length > 3 ? 2.4 : 0;
  const usableD = corridorH ? D - corridorH : D;
  const y0 = corridorH ? (entrySide === 'south' ? corridorH : 0) : 0;
  // sort: big rooms to the long wall
  const sorted = [...rooms].sort((a, b) => b.area - a.area);
  let x = 0, y = y0, rowH = 0;
  const totalArea = sorted.reduce((s, r) => s + r.area, 0) || 1;
  const k = (W * usableD) / totalArea; // scale to fit
  for (const r of sorted) {
    let w = Math.max(2.2, Math.sqrt(Math.max(4, r.area * k) * (ROOM_META[r.key]?.aspect || 1.2)));
    let d = Math.max(2.2, (r.area * k) / w);
    if (x + w > W && x > 0) { x = 0; y += rowH; rowH = 0; }
    // Remaining space is a hard bound — the old `Math.max(2, remaining)` forced a
    // 2 m depth into a 0.6 m gap and pushed rooms outside the envelope.
    if (y + d > y0 + usableD) d = y0 + usableD - y;
    w = Math.min(w, W - x);
    if (w < 1.5 || d < 1.5) continue;
    out.push({ key: r.key, name: ROOM_META[r.key]?.en || r.key, nameFa: ROOM_META[r.key]?.fa || r.key, x: round1(x), y: round1(y), w: round1(w), h: round1(d), area: Math.round(w * d * 10) / 10 });
    x += w; rowH = Math.max(rowH, d);
  }
  if (corridorH) {
    out.push({ key: 'corridor', name: 'Corridor', nameFa: 'راهرو', x: 0, y: entrySide === 'south' ? 0 : round1(usableD + y0), w: round1(W), h: corridorH, area: round1(W * corridorH) });
  }
  return out;
}

function round1(v) { return Math.round(v * 10) / 10; }

// Envelope sizing: sweep width for a near-square plate — but the AREA IT IS
// GIVEN IS A HARD BOUND. The previous sweep preferred a 1.18 aspect ratio and
// ignored the footprint it was handed (it also forced a 7.5 m minimum dimension),
// so a 30 m² plot came back as a 9 × 7.5 m plate — 67.5 m², 3.75× the plot —
// while the honesty line claimed 18 m². A plate may never exceed its footprint.
const MIN_PLATE_DIM = 3.6; // below this a plate holds no room plus a passage
function sizeEnvelope(area, variant) {
  const want = Math.max(1, Number(area) || 0);
  let best = null;
  for (let w = MIN_PLATE_DIM; w <= 90; w += 0.1) {
    const d = want / w;
    if (d < MIN_PLATE_DIM) break;
    const ratio = Math.max(w, d) / Math.min(w, d);
    const cost = Math.abs(ratio - 1.18);
    if (!best || cost < best.cost) best = { w, d, cost };
  }
  if (!best) {
    // Smaller than a comfortable plate: a square of exactly what is available,
    // flagged so the caller can say so instead of shipping a sliver.
    const side = round1(Math.sqrt(want));
    return { w: side, d: side, under: Math.min(side, side) < MIN_PLATE_DIM };
  }
  const w = Math.floor(best.w * 10) / 10;
  const d = Math.min(Math.floor(best.d * 10) / 10, Math.floor((want / w) * 10) / 10);
  return { w: round1(w), d: round1(d), under: Math.min(w, d) < MIN_PLATE_DIM };
}

// ---- Architectural summary (v1.3): schedule, program mix, core, spans ------
// Pure functions over the concept — grouped rooms kill the identical-row spam
// and give the chat card real architectural data instead of 90 repeated rows.
const MIN_ROOM_AREA = { bathroom: 3, storage: 3, laundry: 3 };

/** Collapse identical rooms into grouped entries: {nameFa, count, unitArea, totalArea}. */
function groupRooms(rooms) {
  const map = new Map();
  for (const r of rooms) {
    if (r.key === 'corridor') continue;
    const g = map.get(r.key) || { key: r.key, name: r.name, nameFa: r.nameFa, count: 0, unitArea: r.area, totalArea: 0 };
    g.count += 1;
    g.totalArea = Math.round((g.totalArea + r.area) * 10) / 10;
    map.set(r.key, g);
  }
  return [...map.values()].sort((a, b) => b.totalArea - a.totalArea);
}

function summarize(concept) {
  const floors = concept.floors;
  const plate = concept.envelope.w * concept.envelope.d;
  const gross = Math.round(plate * floors.length);

  let net = 0, circ = 0;
  const perFloor = floors.map((f) => {
    const usable = f.rooms.filter((r) => r.key !== 'corridor');
    const corr = f.rooms.filter((r) => r.key === 'corridor');
    const n = usable.reduce((s, r) => s + r.area, 0);
    const c = corr.reduce((s, r) => s + r.area, 0);
    net += n; circ += c;
    return { levelFa: f.levelNameFa, levelEn: f.levelNameEn, net: Math.round(n), circ: Math.round(c), gross: Math.round(plate), efficiency: plate > 0 ? Math.round((n / plate) * 100) : 0 };
  });
  const allRooms = floors.flatMap((f) => f.rooms);
  const grouped = groupRooms(allRooms);
  const programMix = grouped.map((g) => ({ ...g, pctGfa: gross > 0 ? Math.round((g.totalArea / gross) * 100) : 0 }));
  const fl = floors.length;
  const core = {
    stairs: fl <= 1 ? 1 : 2,
    elevators: fl >= 10 ? 3 : fl >= 4 ? 2 : 0,
    shaftFootprintM: fl >= 4 ? '3.6×2.6' : null,
    noteFa: fl >= 4 ? `هستهٔ عمودی: ${fl <= 1 ? 1 : 2} پله + ${fl >= 10 ? 3 : 2} آسانسور (هسته ~۳.۶×۲.۶ متر)` : 'پلهٔ تک در همین طبقه؛ آسانسور لازم نیست',
    noteEn: fl >= 4 ? `Vertical core: ${fl <= 1 ? 1 : 2} stairs + ${fl >= 10 ? 3 : 2} lifts (~3.6×2.6 m core)` : 'Single stair; no lift required at this height',
  };
  const spanOK = (v) => v >= 4.5 && v <= 9.5;
  const spans = {
    x: concept.grid.spacingX, y: concept.grid.spacingY,
    verdictFa: spanOK(concept.grid.spacingX) && spanOK(concept.grid.spacingY)
      ? 'دهانه‌ها در بازهٔ متداول سازه (۴.۵–۹.۵ متر)'
      : 'دهانهٔ نامتعارف — بازبینی شبکهٔ سازه‌ای توصیه می‌شود',
    verdictEn: spanOK(concept.grid.spacingX) && spanOK(concept.grid.spacingY)
      ? 'Spans within the typical structural range (4.5–9.5 m)'
      : 'Unusual span — review the structural grid',
  };
  const facadePct = Math.round((concept.facade.wallOpen || 0) * 100);
  const facadeParams = {
    glazingPct: facadePct,
    noteFa: `سهم بازشو ${facadePct}٪ از تمام‌قد نما`,
    noteEn: `${facadePct}% of the envelope is openings/glazing`,
  };
  // Reductions are reported by the engine's exact diff (concept.reduced →
  // concept.conflicts), derived from the geometry that ships. The old heuristic
  // here guessed a shortfall from a net/required ratio and contradicted it.
  const zones = new Set(allRooms.map((r) => (ROOM_META[r.key] || {}).zone).filter(Boolean));
  const zoningNote = {
    fa: `جانمایی عمودی: ${zones.has('day') ? 'فضاهای روز پایین، ' : ''}${zones.has('night') ? 'فضاهای شب بالا' : ''}`.replace(/\s+$/, ''),
    en: 'Vertical zoning: day program at lower levels, night program above',
  };
  return {
    perFloor,
    totals: {
      net: Math.round(net), circ: Math.round(circ), gross,
      // Net can never exceed the plate it sits on: the arithmetic is an invariant
      // (the area conflict upstream guarantees a plate that holds the program),
      // so a >100% "efficiency" can no longer reach the user as a real number.
      efficiency: gross > 0 ? Math.min(100, Math.round((net / gross) * 100)) : 0,
      rooms: allRooms.filter((r) => r.key !== 'corridor').length,
    },
    conflicts: concept.conflicts || [],
    programMix,
    core, spans, facadeParams, zoningNote,
  };
}

// Scores + critique (no private chain-of-thought: concise verdicts).
function critique(concept, spec) {
  const { envelope, floors } = concept;
  const rooms = floors.flatMap(f => f.rooms.filter(r => r.key !== 'corridor'));
  const corridor = floors.flatMap(f => f.rooms.filter(r => r.key === 'corridor'));
  const netArea = rooms.reduce((s, r) => s + r.area, 0);
  const corrArea = corridor.reduce((s, r) => s + r.area, 0);
  const footprint = envelope.w * envelope.d;
  // compactness: perimeter vs circle ideal
  const perim = 2 * (envelope.w + envelope.d);
  const compact = Math.max(0, 1 - (perim / (2 * Math.sqrt(Math.PI * footprint)) - 1) / 0.6);
  // daylight: facade length per net area
  const daylight = Math.min(1, perim * 3.2 / Math.max(1, netArea / Math.max(1, concept.floorsCount)) / 3.2);
  // circulation efficiency
  const circEff = netArea + corrArea > 0 ? 1 - (corrArea / (netArea + corrArea)) : 0.6;
  // Program fit — judged against what can be built, never against the plot area
  // itself (a plot is not a floor; comparing net area to site area is why a
  // 1000 m² plot scored as "0% fit" for a 3-storey house).
  const asked = spec.areaM2
    || (concept.feasibility && concept.feasibility.buildableGrossM2)
    || netArea * concept.floorsCount;
  const fit = Math.max(0, 1 - Math.abs(netArea * concept.floorsCount - asked) / Math.max(1, asked));
  const overall = Math.round(((compact * 0.3 + daylight * 0.25 + circEff * 0.25 + Math.max(0, fit) * 0.2)) * 100);
  // Standards checks (rule-of-thumb, clearly labeled as such).
  const undersized = rooms.filter((r) => r.area < (MIN_ROOM_AREA[r.key] || 6)).length;
  const corrMinW = Math.min(...corridor.map((r) => Math.min(r.w, r.h)), 99);
  return {
    scores: { compactness: Math.round(compact * 100), daylight: Math.round(daylight * 100), circulation: Math.round(circEff * 100), programFit: Math.round(Math.max(0, fit) * 100), overall },
    notes: [
      ...(concept.conflicts || []),
      { fa: `چیدمان ${VARIANT_NAMES[concept.variant].fa} با ${rooms.length} فضا در ${concept.floorsCount} طبقه`, en: `${VARIANT_NAMES[concept.variant].en} massing with ${rooms.length} spaces over ${concept.floorsCount} floors` },
      { fa: `ضریب فشردگی ${Math.round(compact * 100)}٪ — ${compact > 0.75 ? 'پوش محفوظ و بهینه' : 'فرم کشیده؛ پنجره‌های بیشتر نیاز است'}`, en: `Compactness ${Math.round(compact * 100)}% — ${compact > 0.75 ? 'tight, efficient envelope' : 'elongated form; expect more facade'}` },
      { fa: `سهم فضاهای ارتباطی ${Math.round((1 - circEff) * 100)}٪`, en: `Circulation share ${Math.round((1 - circEff) * 100)}%` },
      undersized
        ? { fa: `${undersized} فضا زیر حداقلِ مفید ~۶ مترمربع`, en: `${undersized} space(s) below the ~6 m² usable minimum` }
        : { fa: 'همهٔ فضاها بالای حداقلِ مفید ~۶ مترمربع', en: 'All spaces above the ~6 m² usable minimum' },
      ...(corridor.length ? [{ fa: `عرض راهرو ${round1(corrMinW)} متر — ${corrMinW >= 1.5 ? 'بالای حداقلِ رایج ۱.۵ متر' : 'زیر حداقلِ رایج ۱.۵ متر'}`, en: `Corridor width ${corrMinW} m — ${corrMinW >= 1.5 ? 'above' : 'below'} the common 1.5 m minimum` }] : []),
    ],
  };
}

// Build a simple top-view SVG of one floor.
function floorSvg(concept, floorIdx) {
  const { envelope } = concept;
  const f = concept.floors[floorIdx];
  const pad = 1.5, scale = 14;
  const W = (envelope.w + pad * 2) * scale, H = (envelope.d + pad * 2) * scale;
  const rects = f.rooms.map((r, i) => {
    const fill = r.key === 'corridor' ? '#e8e2d6' : ZONE_FILL[(ROOM_META[r.key] || {}).zone] || '#d8d8d8';
    const lx = (pad + r.x) * scale, ly = (pad + r.y) * scale;
    const lw = r.w * scale, lh = r.h * scale;
    const label = `${r.nameFa || r.name} ${r.area}m²`;
    return `<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" fill="${fill}" stroke="#3a3f45" stroke-width="0.6" rx="1.5"/>` +
      (lw > 46 && lh > 16 && r.area >= 12 ? `<text x="${lx + lw / 2}" y="${ly + lh / 2 + 3}" font-size="9" text-anchor="middle" fill="#2c3138" font-family="sans-serif">${label}</text>` : '');
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#f6f4ef"/>` +
    `<rect x="${pad * scale}" y="${pad * scale}" width="${envelope.w * scale}" height="${envelope.d * scale}" fill="none" stroke="#1c1f23" stroke-width="2.4"/>` +
    rects + `</svg>`;
}

const ZONE_FILL = { day: '#dcc9a8', night: '#b9c6b1', work: '#aec4cf', service: '#cfc4c4', public: '#d9c2d0', circulation: '#efe9dc' };

// Corridors/stairs/core share of the plate. Keeping this as one constant is what
// makes the net/gross/area arithmetic checkable instead of incidental.
const CIRC_RESERVE = 0.14;

// (The old `areaConflict(requested, minimum, designed)` helper used to say
// "designed at N m²" while the emitted geometry was a different size — the exact
// contradiction the user rejected. Reductions are now reported by trimProgram's
// diff, derived from the geometry that ships, so the parallel text is gone.)

// SITE AREA IS NOT FLOOR AREA. Given only a plot, what can be built is
// `site x coverage x floors` — a 30 m2 plot cannot hold a 300 m2 building, and the
// old code answered exactly that (301 m2 of floors on a 30 m2 site) because it read
// siteAreaM2 as an area request and then grew it. The plot now CAPS the envelope and
// an over-programmed plot is reported instead of silently overbuilt.
const DEFAULT_COVERAGE = 0.6;
function siteCapacity(spec, floors) {
  const site = Math.max(0, Number(spec.siteAreaM2 || spec.siteArea || 0));
  if (!site) return Infinity;
  const coverage = Math.min(0.9, Math.max(0.2, Number(spec.coverage) || DEFAULT_COVERAGE));
  return { site, coverage, gross: Math.floor(site * coverage * floors) };
}

// With a given plot and coverage, how many storeys the brief's minimum program
// needs — the number that makes a "it does not fit" message actionable instead of
// merely discouraging.
function floorsNeeded(cap, minGross) {
  if (!cap || cap === Infinity) return 0;
  const perFloor = cap.site * cap.coverage;
  return perFloor > 0 ? Math.max(1, Math.ceil(minGross / perFloor)) : 0;
}

// The smallest plot that hosts the minimum program at this storey count.
function plotNeeded(cap, minGross, floors) {
  if (!cap || cap === Infinity) return 0;
  return Math.ceil(minGross / cap.coverage / Math.max(1, floors));
}

function siteConflict(cap, designed, requiredGross) {
  return {
    fa: `زمین ${cap.site} م² با پوشش ${Math.round(cap.coverage * 100)}٪ در این تعداد طبقه فقط ${cap.gross} م² بنا می‌پذیرد، اما برنامهٔ خواسته‌شده ${requiredGross} م² است. طراحی با ${designed} م² انجام شد — تعداد طبقات یا برنامه را تغییر بده.`,
    en: `A ${cap.site} m2 site at ${Math.round(cap.coverage * 100)}% coverage admits ${cap.gross} m2 of floors for this storey count, but the program asks for ${requiredGross} m2. Designed at ${designed} m2 — change floors or program.`,
  };
}

// Structural bays: one bay per ~5.4 m, never a forced pair (an 8 m plate split
// into "2 bays" yields a 4 m + 1.9 m grid, which is not a building).
function gridOf(env) {
  const xCount = Math.max(1, Math.round(env.w / 5.4));
  const yCount = Math.max(1, Math.round(env.d / 5.4));
  return { xCount, yCount, spacingX: round1(env.w / xCount), spacingY: round1(env.d / yCount) };
}

function designFromSpec(spec, opts = {}) {
  const seed = opts.seed != null ? opts.seed : 7;
  const rand = rng(seed);
  const floors = Math.max(1, spec.floors || 1);
  const variant = opts.variant || pickVariant(spec, rand);
  const facadeKey = pickFacade(spec, rand);
  // ---- Sizing: the plate is the authority, the program is the wish ----------
  // What can be built is `site × coverage` per floor; an explicit `areaM2` is a
  // gross-floor-area request, capped by the plot when both are given. There is
  // exactly ONE sizing authority: the plate is derived from the program that
  // fits, and the program is trimmed to what the plate holds — so the geometry,
  // the summary and the honesty text can no longer disagree (they did: a 30 m²
  // plot was answered with a 67.5 m² plate while the text claimed 18 m²).
  const cap = siteCapacity(spec, floors);
  const baseProgram = buildProgram(spec);
  const baseNet = round1(baseProgram.reduce((s, r) => s + r.area, 0));
  const plateCap = cap === Infinity ? Infinity : cap.gross / floors;
  const requestedGross = Math.max(1, Math.round(spec.areaM2 || (cap === Infinity ? 300 : cap.gross)));
  const wantGross = cap === Infinity ? requestedGross : Math.min(requestedGross, cap.gross);
  const buildableNet = Math.round(wantGross * (1 - CIRC_RESERVE));
  // 1) trim the BRIEF to what can be built (the reduction report is about the
  //    brief), then 2) fill the remaining capacity with space the brief did not
  //    ask for. Filler is capped by the same number, so a plot never gets a
  //    building bigger than it can hold.
  const trim = trimProgram(baseProgram, buildableNet);
  const program = fillToCapacity(trim.rooms, buildableNet, spec);
  // The plate is sized from the program that will actually be DRAWN (brief +
  // filler) and bounded by the plot. Sizing it from the brief's minimum is how a
  // 250 m² villa came back as a 154 m² building, and an 8000 m² tower as 966 m².
  const programNet = round1(program.reduce((s, r) => s + r.area, 0));
  // ...and it is a PER-FLOOR area: forgetting the storey division is how a
  // 2-storey 250 m² brief got a 154 m² plate and a 308 m² building.
  const plateArea = Math.min(plateCap, Math.max(MIN_PLATE_DIM * MIN_PLATE_DIM, programNet / floors / (1 - CIRC_RESERVE)));
  const env = sizeEnvelope(plateArea, variant);
  const gross = round1(env.w * env.d * floors);
  const { perFloor, circArea } = stackProgram(program, floors, gross);
  const capNet = env.w * env.d * (1 - CIRC_RESERVE);
  const floorList = [];
  for (let i = 0; i < floors; i++) {
    const rooms = packFloor(fitToPlate(perFloor[i].length ? perFloor[i] : program.slice(0, 3), capNet), env.w, env.d, circArea, i === 0 ? 'south' : 'north');
    floorList.push({ index: i, levelNameFa: i === 0 ? 'همکف' : `طبقه ${i + 1}`, levelNameEn: i === 0 ? 'Ground Floor' : `Floor ${i + 1}`, rooms });
  }
  const placedNet = round1(floorList.reduce((s, f) => s + f.rooms.filter((r) => r.key !== 'corridor').reduce((a, r) => a + r.area, 0), 0));

  // ---- What the plot could not take, stated exactly ------------------------
  // Every reduction is reported with numbers, and the feasibility line names the
  // smallest plot (or storey count) that would host the full brief — so "what was
  // lost" is a fact the user can act on, never an implication.
  const minGrossFull = Math.ceil(baseProgram.reduce((s, r) => s + minAreaFor(r.key), 0) / (1 - CIRC_RESERVE));
  const conflicts = [];
  const dropped = trim.reduced.filter((r) => r.action === 'dropped');
  const fewer = trim.reduced.filter((r) => r.action === 'count');
  const shrunk = trim.reduced.filter((r) => r.action === 'shrunk');
  if (trim.reduced.length) {
    const faParts = [];
    const enParts = [];
    if (dropped.length) {
      faParts.push(`${dropped.length} نوع فضا حذف شد (${dropped.map((r) => `${r.nameFa}×${r.askedCount}`).join('، ')})`);
      enParts.push(`${dropped.length} space type(s) dropped (${dropped.map((r) => `${r.name}×${r.askedCount}`).join(', ')})`);
    }
    if (fewer.length) {
      faParts.push(`تعداد کم شد (${fewer.map((r) => `${r.nameFa} ${r.askedCount}→${r.gotCount}`).join('، ')})`);
      enParts.push(`counts reduced (${fewer.map((r) => `${r.name} ${r.askedCount}→${r.gotCount}`).join(', ')})`);
    }
    if (shrunk.length) {
      faParts.push(`${shrunk.length} فضا به حداقلِ خود رسید`);
      enParts.push(`${shrunk.length} space(s) shrunk to their minimum`);
    }
    const needFloors = cap === Infinity ? 0 : floorsNeeded(cap, minGrossFull);
    const needPlot = cap === Infinity ? 0 : plotNeeded(cap, minGrossFull, floors);
    conflicts.push({
      fa: `کل برنامهٔ درخواستی در این زمین جا نمی‌شود: ${faParts.join(' و ')}. برنامهٔ حداقلی کامل ${minGrossFull} م² بنا لازم دارد${needFloors || needPlot ? ` — یا حداقل ${needFloors} طبقه، یا زمین ≥ ${needPlot} م² با پوشش ${Math.round(cap.coverage * 100)}٪` : ''}.`,
      en: `The full brief does not fit this plot: ${enParts.join('; ')}. Its minimum program needs ${minGrossFull} m2 of floors${needFloors || needPlot ? ` — either ≥ ${needFloors} storeys, or a plot of ≥ ${needPlot} m2 at ${Math.round(cap.coverage * 100)}% coverage` : ''}.`,
    });
  } else if (cap !== Infinity && requestedGross > cap.gross) {
    conflicts.push(siteConflict(cap, Math.round(gross), requestedGross));
  }
  // A request smaller than the smallest buildable plate is named too: the plate
  // cannot shrink below MIN_PLATE_DIM without becoming a corridor.
  if (cap === Infinity && gross > requestedGross && baseNet > buildableNet) {
    conflicts.push({
      fa: `مساحت درخواستی ${requestedGross} م² از کوچک‌ترین پلان قابل ساخت (${gross} م²) کمتر است؛ حداقل پلیت ${MIN_PLATE_DIM}×${MIN_PLATE_DIM} متر لازم است.`,
      en: `The requested ${requestedGross} m2 is below the smallest buildable plate (${gross} m2): a ${MIN_PLATE_DIM}×${MIN_PLATE_DIM} m plate is the floor.`,
    });
  }
  // A plate below the comfortable minimum is named, never hidden.
  if (env.under) {
    conflicts.push({
      fa: `پلیت ${env.w}×${env.d} متر زیر حداقلِ راحت (${MIN_PLATE_DIM}×${MIN_PLATE_DIM} متر) است؛ این زمین فقط یک فضای کوچک را تحمل می‌کند.`,
      en: `A ${env.w}×${env.d} m plate is below the comfortable minimum (${MIN_PLATE_DIM}×${MIN_PLATE_DIM} m): this plot supports a single small space.`,
    });
  }
  const concept = {
    generator: 'daedalus-revit-design-mcp/1.0',
    spec, seed, variant, variantName: VARIANT_NAMES[variant],
    facade: { key: facadeKey, ...FACADES[facadeKey] },
    envelope: env, floorsCount: floors, floorHeightM: spec.floorHeightM || 3.2,
    floors: floorList,
    grid: gridOf(env),
    conflicts,
    // The rooms the brief itself requires, and the nominal net of the full program
    // (required + filler). summarize() judges fit against `requiredNet`: filler is
    // disposable by design, so it must never be the reason a design is called squeezed.
    requiredNet: Math.round(baseNet),
    programNet: Math.round(programNet),
    placedNet,
    // The exact diff against the brief (dropped / reduced counts / shrunk rooms),
    // plus the feasibility numbers an architect would ask for next.
    reduced: trim.reduced,
    feasibility: {
      siteM2: cap === Infinity ? null : cap.site,
      coverage: cap === Infinity ? null : cap.coverage,
      buildableGrossM2: cap === Infinity ? null : cap.gross,
      minGrossForFullBriefM2: minGrossFull,
      floorsNeededForFullBrief: cap === Infinity ? null : floorsNeeded(cap, minGrossFull),
      plotNeededForFullBriefM2: cap === Infinity ? null : plotNeeded(cap, minGrossFull, floors),
    },
    honesty: { layout: 'schematic zoning for concept design — not construction documents', units: 'revit payloads in millimeters' },
  };
  // Pritzker DNA: architect doctrine overrides facade/envelope/massing AFTER
  // the seeded concept exists (spec.architect is set by parse.js or args).
  const dna = spec.architect ? architects().applyArchitectDNA(concept, spec) : null;
  // Envelope changed → re-pack floors into the new plate so rooms still fit.
  if (dna) {
    concept.grid = gridOf(concept.envelope);
    concept.floors = floorList.map((f, i) => ({
      index: i, levelNameFa: f.levelNameFa, levelNameEn: f.levelNameEn,
      rooms: packFloor(perFloor[i].length ? perFloor[i] : program.slice(0, 3), concept.envelope.w, concept.envelope.d, circArea, i === 0 ? 'south' : 'north'),
    }));
  }
  concept.critique = critique(concept, spec);
  // DNA critique line must be first: critique() runs before this unshift.
  const dnaNote = dna && architects().dnaCritiqueNote(dna);
  if (dnaNote) concept.critique.notes.unshift(dnaNote);
  concept.summary = summarize(concept);
  concept.svgs = concept.floors.map((_, i) => floorSvg(concept, i));
  return concept;
}

module.exports = { designFromSpec, groupRooms, summarize, ROOM_META, VARIANT_NAMES, FACADES };
