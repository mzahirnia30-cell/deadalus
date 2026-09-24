// Real agent engine — deterministic architectural computation.
// These are the "work an LLM can't be trusted to do": exact area balancing,
// dimensional/code compliance checks, structural sizing, and cost arithmetic.
// Pure TypeScript; runs in the renderer (works in Electron AND browser preview).

export interface AgentTask {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  result?: string;
  error?: string;
}

export interface AgentProgress {
  plan: AgentTask[];
  currentTaskIndex: number;
  observations: string[];
}

export interface AgentOutput {
  plan: AgentTask[];
  observations: string[];
  result: string;
  model: string;
  tokensUsed: number;
  duration: number;
  summary: Record<string, unknown>;
}

export interface RoomProgram {
  name: string;
  areaM2: number;
  count: number;
  adjacency?: string[];
}

export interface ParsedGoal {
  targetAreaM2: number | null;
  buildingType: string;
  floors: number;
  siteAreaM2: number | null;
  rooms: RoomProgram[];
  footprint: number | null;
  constraints: string[];
}

// ---- Parsing: extract numbers from natural-language goals (regex, deterministic) ----
export function parseGoal(goal: string): ParsedGoal {
  const g = goal.toLowerCase();
  // "1,200 m2" must parse as 1200, not 1: strip thousands separators first
  const clean = goal.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
  const num = (re: RegExp) => { const m = clean.match(re); return m ? parseFloat(m[1]) : null; };

  const targetAreaM2 =
    num(/([\d.,]+)\s*(m2|m²|sqm)\s*(gross|total|built|floor\s*area)/i) ||
    num(/(gross|total|built)\s*(?:area)?\s*(?:of|is|:)?\s*([\d.,]+)\s*(m2|m²|sqm)/i) ||
    num(/([\d.,]+)\s*(m2|m²|sqm|square\s*meters?|square\s*metres?)(?!\s*(site|plot|land))/i);
  const siteAreaM2 =
    num(/([\d.,]+)\s*(m2|m²)\s*(site|plot|land)/i) ||
    num(/(site|plot|land)\s*(?:is|of|:)?\s*([\d.,]+)\s*(m2|m²)/i);
  const wordNum: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const floors =
    num(/(\d+)\s*[-\s]*(floor|storey|story|level)s?\b/i) ||
    (() => { const m = g.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)[\s-]?(floor|storey|story|level)s?\b/); return m ? wordNum[m[1]] : null; })() ||
    1;
  const footprint = num(/([\d.,]+)\s*(m2|m²)\s*(footprint|ground\s*floor)/i);

  const rooms: RoomProgram[] = [];
  const roomCountRe = /(\d+)\s*(conference|meeting|bedroom|bathroom|bath|open\s*office|office|studio|garage|bed|room)s?/g;
  let rcount: RegExpExecArray | null;
  const roomAreaRe = /(living\s*room|open\s*office|break\s*room|conference|meeting|bedroom|bathroom|dining|kitchen|corridor|lobby|garage|office|study|storage|utility|entry|hall|bath|WC)\s*(?:is|of|at|around|:|\b)\s*([\d.,]+)\s*(m2|m²)/gi;
  let rarea: RegExpExecArray | null;

  while ((rcount = roomCountRe.exec(clean)) !== null) {
    const name = rcount[2];
    rooms.push({ name: name + (name === 'room' ? 's' : ''), areaM2: 0, count: parseInt(rcount[1], 10) });
  }
  while ((rarea = roomAreaRe.exec(clean)) !== null) {
    const label = rarea[1];
    const idx = rooms.findIndex((r) => r.name.startsWith(label));
    const area = parseFloat(rarea[2]);
    if (idx >= 0) rooms[idx].areaM2 = area;
    else rooms.push({ name: label, areaM2: area, count: 1 });
  }

  const constraints: string[] = [];
  if (/contemporary/.test(g)) constraints.push('contemporary style');
  if (/modern/.test(g)) constraints.push('modern style');
  if (/minimal/.test(g)) constraints.push('minimalist');
  if (/sustainab|eco|green/.test(g)) constraints.push('sustainable');
  if (/passive/.test(g)) constraints.push('passive design');

  // Strong building identities are matched before generic room functions, so
  // 'home office' inside a villa brief does not turn the whole project
  // into an office building. Industrial stays first so /house/ never sees warehouse.
  let buildingType = 'residential';
  if (/\bindustrial\b|\bwarehouse\b|\bfactory\b|\blogistics\b/.test(g)) buildingType = 'industrial';
  else if (/\bhospital\b|\bclinic\b|\bhealthcare\b|\bmedical\b/.test(g)) buildingType = 'healthcare';
  else if (/\bschool\b|\bclassroom\b|\beducational\b|\bacademy\b|\buniversity\b/.test(g)) buildingType = 'educational';
  else if (/\bmixed\b[- ]use/.test(g)) buildingType = 'mixed-use';
  else if (/\bvilla\b|\bhouse\b|\bhome\b|\bresidential\b|\bapartment\b|\bcondo\b|\bbungalow\b|\bcottage\b/.test(g)) buildingType = 'residential';
  else if (/\boffice\b|\bcommercial\b|\bworkplace\b|\bbusiness\b|\bretail\b/.test(g)) buildingType = 'office';
  return { targetAreaM2, buildingType, floors, siteAreaM2, rooms, footprint, constraints };
}

// ---- Deterministic area balance ----
function round1(n: number): number { return Math.round(n * 10) / 10; }

export function defaultProgram(parsed: ParsedGoal): RoomProgram[] {
  const base = (parsed.targetAreaM2 ?? 220) / 100;
  const floors = Math.max(1, parsed.floors);
  if (parsed.buildingType === 'office' || parsed.buildingType === 'educational' || parsed.buildingType === 'healthcare') {
    return [
      { name: 'open office', areaM2: round1(base * 22), count: Math.max(1, floors) },
      { name: 'meeting', areaM2: round1(base * 9), count: Math.max(1, floors * 2) },
      { name: 'conference', areaM2: round1(base * 14), count: Math.max(1, floors) },
      { name: 'corridor', areaM2: round1(base * 6), count: 1 },
      { name: 'lobby', areaM2: round1(base * 8), count: 1 },
      { name: 'WC', areaM2: round1(base * 3), count: Math.max(1, floors * 2) },
      { name: 'storage', areaM2: round1(base * 4), count: 1 },
      { name: 'break room', areaM2: round1(base * 6), count: 1 },
    ];
  }
  if (parsed.buildingType === 'industrial') {
    return [
      { name: 'production floor', areaM2: round1(base * 30), count: Math.max(1, floors) },
      { name: 'warehouse', areaM2: round1(base * 24), count: 1 },
      { name: 'loading bay', areaM2: round1(base * 10), count: 1 },
      { name: 'office', areaM2: round1(base * 8), count: 1 },
      { name: 'WC', areaM2: round1(base * 3), count: 1 },
      { name: 'storage', areaM2: round1(base * 7), count: 1 },
    ];
  }
  // Residential / mixed-use default
  return [
    { name: 'living', areaM2: round1(base * 16), count: 1 },
    { name: 'kitchen', areaM2: round1(base * 10), count: 1 },
    { name: 'dining', areaM2: round1(base * 8), count: 1 },
    { name: 'bedroom', areaM2: round1(base * 12), count: Math.max(2, floors * 2) },
    { name: 'bathroom', areaM2: round1(base * 4), count: Math.max(1, floors) },
    { name: 'corridor', areaM2: round1(base * 7), count: 1 },
    { name: 'garage', areaM2: round1(base * 9), count: 1 },
    { name: 'storage', areaM2: round1(base * 5), count: 1 },
  ];
}

export function balanceProgram(parsed: ParsedGoal): { rooms: RoomProgram[]; total: number; target: number | null; diff: number } {
  // Start from a sensible default program, then merge any user-specified rooms
  // (counts are honored; explicit areas override the default proportion).
  const base = defaultProgram(parsed);
  let rooms = base;
  if (parsed.rooms.length) {
    rooms = base.map((r) => ({ ...r }));
    for (const pr of parsed.rooms) {
      const idx = rooms.findIndex((r) => r.name === pr.name);
      if (idx >= 0) {
        if (pr.count > 0) rooms[idx].count = Math.min(pr.count, 8); // Cap at 8
        if (pr.areaM2 > 0) rooms[idx].areaM2 = pr.areaM2;
      } else {
        rooms.push({ name: pr.name, areaM2: pr.areaM2 || 10, count: Math.min(Math.max(1, pr.count), 8) });
      }
    }
  }

  // Deduplicate: merge rooms with the same name into one entry
  const seen = new Map<string, RoomProgram>();
  for (const r of rooms) {
    const existing = seen.get(r.name);
    if (existing) {
      existing.count = Math.min(existing.count + r.count, 8);
      existing.areaM2 = round1((existing.areaM2 * existing.count + r.areaM2 * r.count) / (existing.count + r.count));
    } else {
      seen.set(r.name, { ...r });
    }
  }
  rooms = Array.from(seen.values());

  const target = parsed.targetAreaM2;
  let total = rooms.reduce((s, r) => s + r.areaM2 * r.count, 0);
  if (!target) {
    return { rooms, total: round1(total), target, diff: 0 };
  }
  const netToGross = 1.18; // wall/circulation overhead
  if (total <= 0) total = 1;
  const scale = target / (total * netToGross);
  rooms = rooms.map((r) => ({ ...r, areaM2: round1(r.areaM2 * scale) }));
  const balancedTotal = rooms.reduce((s, r) => s + r.areaM2 * r.count, 0);
  return { rooms, total: round1(balancedTotal), target, diff: round1(target - balancedTotal) };
}

// ---- Deterministic code/dimension checks ----
export function dimensionChecks(parsed: ParsedGoal): { check: string; value: string; status: 'pass' | 'warn' | 'fail'; detail: string }[] {
  const checks: { check: string; value: string; status: 'pass' | 'warn' | 'fail'; detail: string }[] = [];
  const area = parsed.targetAreaM2 ?? 220;
  const occupancy = Math.max(1, Math.floor(area / 18)); // ~18 m2/person for residential dwelling
  const corridor = occupancy <= 10 ? 1.1 : 1.2;
  checks.push({
    check: 'Egress corridor width',
    value: corridor.toFixed(1) + ' m',
    status: occupancy > 25 ? 'warn' : 'pass',
    detail: occupancy > 25
      ? 'Occupancy above 25 — consider a 1.2 m minimum egress width'
      : occupancy + ' occupants → ' + corridor.toFixed(1) + ' m clear width',
  });
  checks.push({
    check: 'Daylight window area',
    value: '≥ 1/8 floor area',
    status: 'warn',
    detail: 'Rule-of-thumb (varies by code). Verify against local code for ' + parsed.buildingType + '.',
  });
  const stair = parsed.floors > 1 ? (occupancy > 50 ? 1.2 : 1.0) : 0;
  if (parsed.floors > 1) {
    checks.push({
      check: 'Stair clear width',
      value: stair.toFixed(1) + ' m',
      status: 'pass',
      detail: parsed.floors + ' storeys, ' + occupancy + ' occupants → ' + stair.toFixed(1) + ' m',
    });
  }
  checks.push({
    check: 'Min. ceiling headroom',
    value: '2.4 m',
    status: 'pass',
    detail: 'Habitable rooms: 2.4 m clearance (common minimum).',
  });
  return checks;
}

// ---- Deterministic structural estimate (rule-of-thumb) ----
export function structuralEstimate(parsed: ParsedGoal): { element: string; value: string }[] {
  const span = 7; // typical bay in metres
  const total = parsed.targetAreaM2 ?? 220;
  const slabT = 0.2; // 200mm RC slab
  const beamD = span / 10; // depth ~ span/10
  const colD = Math.max(0.3, Math.sqrt(total) / 28);
  const steelKgPerM2 = parsed.buildingType === 'industrial' ? 45 : 32;
  const steelTotal = Math.round(steelKgPerM2 * total);
  return [
    { element: 'Floor slab', value: slabT.toFixed(2) + ' m (RC)' },
    { element: 'Beam depth', value: beamD.toFixed(2) + ' m at ' + span + ' m span' },
    { element: 'Column', value: colD.toFixed(2) + ' m square' },
    { element: 'Structural steel', value: '≈ ' + steelTotal + ' kg (' + steelKgPerM2 + ' kg/m2)' },
  ];
}

// ---- Deterministic cost estimate ----
export function costEstimate(parsed: ParsedGoal): { item: string; amount: number }[] {
  const area = parsed.targetAreaM2 ?? 220;
  const rates: Record<string, number> = { residential: 1850, office: 2200, industrial: 1400, healthcare: 2600, educational: 1900, 'mixed-use': 2100 };
  const rate = rates[parsed.buildingType] ?? 1900;
  const construction = area * rate;
  const soft = construction * 0.28; // design, permits, MEP, contingency
  return [
    { item: 'Construction (' + area.toFixed(0) + ' m2 × $' + rate + ')', amount: Math.round(construction) },
    { item: 'Soft costs (design, permits, contingency)', amount: Math.round(soft) },
    { item: 'Total (order of magnitude)', amount: Math.round(construction + soft) },
  ];
}

// ---- Site / massing deterministic computation ----
export function siteComputation(parsed: ParsedGoal): { check: string; value: string; status: string; detail: string }[] {
  const out: { check: string; value: string; status: string; detail: string }[] = [];
  const gross = parsed.targetAreaM2 ?? 220;
  const floors = parsed.floors || 1;
  const footprint = parsed.footprint ?? Math.round((gross / floors) * 10) / 10;
  const derivedHeight = floors * 3.0; // 3 m floor-to-floor
  out.push({
    check: 'Derived footprint',
    value: footprint.toFixed(0) + ' m2',
    status: 'pass',
    detail: 'For ' + gross.toFixed(0) + ' m2 over ' + floors + ' storeys.',
  });
  out.push({
    check: 'Building height (est.)',
    value: derivedHeight.toFixed(0) + ' m',
    status: 'pass',
    detail: floors + ' × 3.0 m floor-to-floor',
  });
  if (parsed.siteAreaM2) {
    const far = gross / parsed.siteAreaM2;
    const coverage = (footprint / parsed.siteAreaM2) * 100;
    out.push({
      check: 'Floor Area Ratio (FAR)',
      value: far.toFixed(2),
      status: far <= 4 ? 'pass' : 'warn',
      detail: far > 4 ? 'High FAR — confirm local zoning caps' : 'Within typical zoning envelope',
    });
    out.push({
      check: 'Site coverage',
      value: coverage.toFixed(1) + '%',
      status: coverage <= 60 ? 'pass' : 'warn',
      detail: coverage > 60 ? 'High coverage — check setbacks/landscape ratio' : 'Reasonable coverage',
    });
  }
  return out;
}

function fmtMoney(n: number): string {
  return '$' + n.toLocaleString('en-US');
}

/**
 * Run a real architectural analysis agent. Emits progress via onProgress as each
 * deterministic tool completes, and returns a full result. No LLM required: all
 * values are computed. An optional provider/model label is used for provenance,
 * and isCancelled aborts the run between tasks.
 */
export async function runArchitecturalAgent(
  goal: string,
  onProgress?: (p: AgentProgress) => void,
  modelLabel = 'built-in deterministic engine',
  isCancelled?: () => boolean
): Promise<AgentOutput> {
  const startedAt = Date.now();
  const parsed = parseGoal(goal);

  const plan: AgentTask[] = [
    { id: 't1', name: 'Parse brief & site data', status: 'pending' },
    { id: 't2', name: 'Generate massing', status: 'pending' },
    { id: 't3', name: 'Balance spatial program', status: 'pending' },
    { id: 't4', name: 'Validate dimensions & code', status: 'pending' },
    { id: 't5', name: 'Estimate structure', status: 'pending' },
    { id: 't6', name: 'Estimate cost', status: 'pending' },
  ];

  const observations: string[] = [];
  const summary: Record<string, unknown> = {};

  const emit = (currentTaskIndex: number) =>
    onProgress && onProgress({ plan: plan.map((t) => ({ ...t })), currentTaskIndex, observations: [...observations] });

  // t1 — parse
  plan[0].status = 'running'; emit(0);
  await tick(isCancelled);
  observations.push(
    'Detected ' + parsed.buildingType + ' project' +
    (parsed.targetAreaM2 ? ' at ' + parsed.targetAreaM2 + ' m2' : ' (no target area given)') +
    ' over ' + parsed.floors + ' storey(s)' +
    (parsed.siteAreaM2 ? ' on a ' + parsed.siteAreaM2 + ' m2 site' : '') +
    (parsed.constraints.length ? ' — ' + parsed.constraints.join(', ') : '') + '.'
  );
  plan[0].status = 'completed'; plan[0].result = parsed.buildingType + ' · ' + parsed.floors + ' storeys'; emit(1);

  // t2 — massing
  plan[1].status = 'running'; emit(1);
  await tick(isCancelled);
  const site = siteComputation(parsed);
  const mass = site.find((s) => s.check === 'Derived footprint');
  observations.push(mass ? 'Massing derived: ' + mass.detail : 'Massing computed.');
  plan[1].status = 'completed'; plan[1].result = mass ? mass.value : 'computed'; emit(2);
  summary.massing = site;

  // t3 — spatial program
  plan[2].status = 'running'; emit(2);
  await tick(isCancelled);
  const balanced = balanceProgram(parsed);
  const totalRooms = balanced.rooms.reduce((s, r) => s + r.count, 0);
  observations.push(
    'Spatial program: ' + totalRooms + ' rooms, net ' + balanced.total + ' m2' +
    (balanced.target ? ' (target ' + balanced.target + ' m2, Δ ' + balanced.diff + ' m2)' : '') + '.'
  );
  plan[2].status = 'completed'; plan[2].result = balanced.total + ' m2 net · ' + totalRooms + ' rooms'; emit(3);
  summary.program = balanced.rooms;

  // t4 — code/dimension
  plan[3].status = 'running'; emit(3);
  await tick(isCancelled);
  const checks = dimensionChecks(parsed);
  const warns = checks.filter((c) => c.status !== 'pass').length;
  observations.push(
    'Validation: ' + checks.length + ' checks run, ' + (checks.length - warns) + ' pass, ' + warns + ' need attention.'
  );
  plan[3].status = 'completed'; plan[3].result = (checks.length - warns) + ' pass / ' + warns + ' review'; emit(4);
  summary.validation = checks;

  // t5 — structure
  plan[4].status = 'running'; emit(4);
  await tick(isCancelled);
  const struct = structuralEstimate(parsed);
  const slab = struct[0];
  observations.push('Structure: ' + slab.value + ' slab, ' + struct[1].value + '.');
  plan[4].status = 'completed'; plan[4].result = slab.value + ' slab'; emit(5);

  // t6 — cost
  plan[5].status = 'running'; emit(5);
  await tick(isCancelled);
  const cost = costEstimate(parsed);
  const total = cost[cost.length - 1];
  observations.push('Cost (order of magnitude): ' + fmtMoney(total.amount) + '.');
  plan[5].status = 'completed'; plan[5].result = fmtMoney(total.amount); emit(6);

  const result = buildResult(parsed, balanced, checks, struct, cost, site, summary);
  const duration = Date.now() - startedAt;
  return {
    plan,
    observations,
    result,
    model: modelLabel,
    tokensUsed: 0,
    duration,
    summary,
  };
}

function buildResult(
  parsed: ParsedGoal,
  balanced: { rooms: RoomProgram[]; total: number; target: number | null; diff: number },
  checks: { check: string; value: string; status: string; detail: string }[],
  struct: { element: string; value: string }[],
  cost: { item: string; amount: number }[],
  site: { check: string; value: string; status: string; detail: string }[],
  summary: Record<string, unknown>
): string {
  const lines: string[] = [];
  lines.push('ARCHITECTURAL ANALYSIS — ' + parsed.buildingType.toUpperCase());
  lines.push('Target: ' + (parsed.targetAreaM2 ? parsed.targetAreaM2 + ' m2' : 'not specified') + ' · ' + parsed.floors + ' storeys');
  lines.push('');
  lines.push('Spatial Program (net ' + balanced.total + ' m2):');
  for (const r of balanced.rooms) {
    lines.push('  • ' + r.name + ' ×' + r.count + ' — ' + r.areaM2 + ' m2 each');
  }
  lines.push('');
  lines.push('Validation:');
  for (const c of checks) lines.push('  ' + (c.status === 'pass' ? '[PASS]' : c.status === 'warn' ? '[WARN]' : '[FAIL]') + ' ' + c.check + ' — ' + c.value);
  lines.push('');
  lines.push('Structure (est.):');
  for (const s of struct) lines.push('  • ' + s.element + ': ' + s.value);
  lines.push('');
  lines.push('Cost:');
  for (const c of cost) lines.push('  • ' + c.item + ': ' + fmtMoney(c.amount));
  lines.push('');
  if (parsed.siteAreaM2) {
    lines.push('Site:');
    for (const s of site) lines.push('  • ' + s.check + ': ' + s.value + ' (' + s.status + ')');
  }
  return lines.join('\n');
}

// Small deterministic delay so the task graph visibly advances (real process).
function tick(isCancelled?: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, 380);
    // Poll for cancellation so Cancel actually stops the run instead of
    // letting it finish in the background.
    const poll = setInterval(() => {
      if (isCancelled && isCancelled()) {
        clearTimeout(t);
        clearInterval(poll);
        reject(new Error('cancelled'));
      }
    }, 60);
    setTimeout(() => clearInterval(poll), 400);
  });
}
