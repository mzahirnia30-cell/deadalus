// Deterministic brief engine - turns a free-text project brief into a
// structured, computed deliverable WITHOUT any LLM. Reuses the exact same
// parsers and estimators the AI Agents engine uses, so numbers always agree.
import {
  parseGoal, balanceProgram, siteComputation, dimensionChecks,
  structuralEstimate, costEstimate,
  type ParsedGoal, type RoomProgram,
} from './agentEngine';

export interface BriefRequirement {
  id: string;
  category: 'site' | 'spatial' | 'regulatory' | 'technical' | 'style';
  text: string;
  source: 'parsed' | 'derived';
}

export interface MassingAlternative {
  name: string;
  strategy: string;
  floors: number;
  footprintM2: number;
  heightM: number;
  pros: string[];
  cons: string[];
}

export interface BriefAnalysis {
  parsed: ParsedGoal;
  program: { rooms: RoomProgram[]; totalM2: number; targetM2: number | null; diffM2: number };
  site: { check: string; value: string; status: string; detail: string }[];
  checks: { check: string; value: string; status: 'pass' | 'warn' | 'fail'; detail: string }[];
  structure: { element: string; value: string }[];
  cost: { item: string; amount: number }[];
  requirements: BriefRequirement[];
  checklist: { item: string; phase: string; why: string }[];
  alternatives: MassingAlternative[];
  openQuestions: string[];
  meta: { title: string; type: string; generatedAt: string; engine: string };
}

function titleFromBrief(brief: string, parsed: ParsedGoal): string {
  const words = brief.trim().split(/\s+/).slice(0, 8).join(' ');
  const t = words.charAt(0).toUpperCase() + words.slice(1);
  return (t.length > 60 ? t.slice(0, 57) + '...' : t) + ' - ' + parsed.buildingType;
}

function extractRequirements(brief: string, parsed: ParsedGoal, site: { check: string; value: string; detail: string }[]): BriefRequirement[] {
  const reqs: BriefRequirement[] = [];
  const g = brief.toLowerCase();

  if (parsed.targetAreaM2) reqs.push({ id: 'R1', category: 'spatial', text: 'Total gross floor area of ' + parsed.targetAreaM2 + ' m2', source: 'parsed' });
  if (parsed.siteAreaM2) reqs.push({ id: 'R2', category: 'site', text: 'Site area: ' + parsed.siteAreaM2 + ' m2 (FAR and coverage derived)', source: 'parsed' });
  if (parsed.floors > 1) reqs.push({ id: 'R3', category: 'spatial', text: 'Vertical organization across ' + parsed.floors + ' storeys', source: 'parsed' });
  for (const r of parsed.rooms) {
    reqs.push({ id: 'R-' + r.name, category: 'spatial', text: r.name + (r.count > 1 ? ' x' + r.count : '') + (r.areaM2 ? ' at ' + r.areaM2 + ' m2 each' : ''), source: 'parsed' });
  }
  if (/courtyard|atrium|patio/.test(g)) reqs.push({ id: 'R-cy', category: 'spatial', text: 'Outdoor courtyard / atrium space', source: 'parsed' });
  if (/parking|garage|car/.test(g)) reqs.push({ id: 'R-pk', category: 'site', text: 'On-site parking provision', source: 'parsed' });
  if (/sustainab|eco|green|passive|solar/.test(g)) reqs.push({ id: 'R-sus', category: 'technical', text: 'Sustainable / passive environmental strategy', source: 'parsed' });
  if (/brick|concrete|timber|steel|stone|wood/.test(g)) {
    const mats = (brief.match(/brick|concrete|timber|steel|stone|wood/gi) || []).map((m) => m.toLowerCase());
    reqs.push({ id: 'R-mat', category: 'technical', text: 'Material palette referencing: ' + [...new Set(mats)].join(', '), source: 'parsed' });
  }
  parsed.constraints.forEach((c, i) => reqs.push({ id: 'R-sty' + i, category: 'style', text: c.charAt(0).toUpperCase() + c.slice(1), source: 'parsed' }));
  if (parsed.siteAreaM2) {
    const far = (parsed.targetAreaM2 ?? 0) / parsed.siteAreaM2;
    if (far > 0) reqs.push({ id: 'D-far', category: 'regulatory', text: 'Implied FAR ' + far.toFixed(2) + ' - verify against local zoning cap', source: 'derived' });
  }
  const cov = site.find((s) => s.check === 'Site coverage');
  if (cov) reqs.push({ id: 'D-cov', category: 'regulatory', text: 'Site coverage ' + cov.value + ' - ' + cov.detail, source: 'derived' });
  return reqs;
}

function buildChecklist(parsed: ParsedGoal): { item: string; phase: string; why: string }[] {
  const items: { item: string; phase: string; why: string }[] = [
    { item: 'Confirm legal site boundaries and surveyed topography', phase: 'Pre-design', why: 'All massing depends on the real plot, not the nominal one.' },
    { item: 'Obtain local zoning parameters (FAR cap, coverage, setbacks, height limit)', phase: 'Pre-design', why: parsed.siteAreaM2 ? 'Your implied FAR must be checked against the municipal cap.' : 'Defines the buildable envelope before any design moves.' },
    { item: 'Geotechnical survey (soil bearing)', phase: 'Pre-design', why: 'Foundation type drives a large share of structural cost.' },
  ];
  if (parsed.floors > 1) items.push({ item: 'Confirm egress stair count and width with local code', phase: 'Schematic', why: parsed.floors + ' storeys require protected vertical escape routes.' });
  items.push(
    { item: 'Daylight study for primary habitable rooms', phase: 'Schematic', why: 'Window-to-floor ratio near 1/8 is a common minimum.' },
    { item: 'Structural grid coordination (7 m reference bays)', phase: 'Schematic', why: 'Beam depth and slab thickness assume this grid.' },
    { item: 'MEP shaft and riser locations', phase: 'Design development', why: 'Late relocation of shafts is a classic cost driver.' },
    { item: 'Cost plan review at each milestone', phase: 'Design development', why: 'Order-of-magnitude estimate: ' + (parsed.targetAreaM2 ?? 220) + ' m2 basis.' },
  );
  return items;
}

function buildAlternatives(parsed: ParsedGoal): MassingAlternative[] {
  const gross = parsed.targetAreaM2 ?? 220;
  const site = parsed.siteAreaM2;
  const mk = (name: string, strategy: string, floors: number, pros: string[], cons: string[]): MassingAlternative => ({
    name, strategy, floors,
    footprintM2: Math.round(gross / floors),
    heightM: Math.round(floors * 3.0 * 10) / 10,
    pros, cons,
  });
  const alts = [
    mk('Low-rise spread', 'Single-storey, maximized footprint', 1,
      ['Simple structure and circulation', 'Best daylight access', 'Easiest phased construction'],
      ['Largest footprint - may exceed site coverage limits', 'Longer travel distances']),
    mk('Compact mid-rise', 'Balance of footprint and height', Math.max(2, Math.min(3, Math.ceil(gross / 180))),
      ['Efficient net-to-gross ratio', 'Fits most urban lots', 'Balanced core placement'],
      ['Vertical circulation cost', 'Mid floors get less daylight']),
    mk('Vertical tower', 'Minimized footprint, stacked program', Math.max(4, Math.ceil(gross / 120)),
      ['Smallest site coverage', 'Strong architectural presence', 'Elevator-served core'],
      ['Highest structural cost per m2', 'Core and egress dominate planning', 'Needs zoning height approval']),
  ];
  if (site) {
    for (const a of alts) {
      const cov = (a.footprintM2 / site) * 100;
      if (cov > 60) a.cons.push('Coverage ' + cov.toFixed(0) + '% exceeds typical 60% cap');
    }
  }
  return alts;
}

function openQuestions(parsed: ParsedGoal, brief: string): string[] {
  const q: string[] = [];
  const g = brief.toLowerCase();
  if (!parsed.targetAreaM2) q.push('What total floor area should the project target?');
  if (!parsed.siteAreaM2) q.push('What is the actual site area? FAR and coverage cannot be derived without it.');
  if (!parsed.rooms.length) q.push('Which specific rooms or spaces are required? Program was auto-assumed.');
  if (!/budget|cost|money/.test(g)) q.push('Is there a construction budget ceiling?');
  if (!/client|family|user|occupant|staff|student/.test(g)) q.push('Who are the primary occupants and how many?');
  if (!/orientation|north|south|east|west|sun/.test(g)) q.push('What is the site orientation and solar exposure?');
  return q;
}

export function analyzeBriefDeterministic(brief: string, opts?: { siteInfo?: string; constraints?: string[] }): BriefAnalysis {
  const combined = [brief, opts?.siteInfo || '', (opts?.constraints || []).join(', ')].filter(Boolean).join('. ');
  const parsed = parseGoal(combined);
  const program = balanceProgram(parsed);
  const site = siteComputation(parsed);
  const checks = dimensionChecks(parsed);
  const structure = structuralEstimate(parsed);
  const cost = costEstimate(parsed);
  const siteRows = site.map((s) => ({ check: s.check, value: s.value, detail: s.detail }));
  return {
    parsed,
    program: { rooms: program.rooms, totalM2: program.total, targetM2: program.target, diffM2: program.diff },
    site, checks, structure, cost,
    requirements: extractRequirements(brief, parsed, siteRows),
    checklist: buildChecklist(parsed),
    alternatives: buildAlternatives(parsed),
    openQuestions: openQuestions(parsed, brief),
    meta: {
      title: titleFromBrief(brief, parsed),
      type: parsed.buildingType,
      generatedAt: new Date().toISOString(),
      engine: 'built-in deterministic brief engine v1',
    },
  };
}

export function briefAnalysisToMarkdown(a: BriefAnalysis): string {
  const L: string[] = [];
  const money = (n: number) => '$' + n.toLocaleString('en-US');
  L.push('# ' + a.meta.title);
  L.push('');
  L.push('_Generated ' + new Date(a.meta.generatedAt).toLocaleString() + ' - ' + a.meta.engine + '_');
  L.push('');
  L.push('## 1. Structured Brief');
  L.push('- Building type: ' + a.parsed.buildingType);
  L.push('- Gross floor area: ' + (a.parsed.targetAreaM2 ? a.parsed.targetAreaM2 + ' m2' : 'not specified'));
  L.push('- Storeys: ' + a.parsed.floors);
  if (a.parsed.siteAreaM2) L.push('- Site: ' + a.parsed.siteAreaM2 + ' m2');
  L.push('');
  L.push('## 2. Design Requirements');
  for (const r of a.requirements) L.push('- [' + r.category.toUpperCase() + '] ' + r.text + (r.source === 'derived' ? ' _(derived)_' : ''));
  L.push('');
  L.push('## 3. Spatial Program (net ' + a.program.totalM2 + ' m2' + (a.program.targetM2 ? ', target ' + a.program.targetM2 + ' m2' : '') + ')');
  L.push('');
  L.push('| Space | Count | Area each | Total |');
  L.push('|---|---|---|---|');
  for (const r of a.program.rooms) L.push('| ' + r.name + ' | ' + r.count + ' | ' + r.areaM2 + ' m2 | ' + Math.round(r.areaM2 * r.count * 10) / 10 + ' m2 |');
  L.push('');
  L.push('## 4. Massing Alternatives');
  for (const alt of a.alternatives) {
    L.push('');
    L.push('### ' + alt.name + ' - ' + alt.strategy);
    L.push('- ' + alt.floors + ' storeys, footprint ' + alt.footprintM2 + ' m2, height ' + alt.heightM + ' m');
    L.push('- Pros: ' + alt.pros.join('; '));
    L.push('- Cons: ' + alt.cons.join('; '));
  }
  L.push('');
  L.push('## 5. Validation');
  for (const c of a.checks) L.push('- [' + c.status.toUpperCase() + '] ' + c.check + ': ' + c.value + ' - ' + c.detail);
  L.push('');
  L.push('## 6. Structural Estimate');
  for (const s of a.structure) L.push('- ' + s.element + ': ' + s.value);
  L.push('');
  L.push('## 7. Order-of-Magnitude Cost');
  for (const c of a.cost) L.push('- ' + c.item + ': ' + money(c.amount));
  L.push('');
  L.push('## 8. Design Checklist');
  for (const c of a.checklist) L.push('- [ ] **' + c.phase + '**: ' + c.item + ' - ' + c.why);
  L.push('');
  if (a.openQuestions.length) {
    L.push('## 9. Open Questions for the Client');
    for (const q of a.openQuestions) L.push('- ' + q);
  }
  return L.join('\n');
}
