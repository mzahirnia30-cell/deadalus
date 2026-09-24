// designSummary.test.mjs — behaviour of the deterministic design engine.
//
// The engine is what turns an architectural brief into a program, so it is run
// for real here (the shipped revit-design-mcp module, and through the MCP stdio
// boundary). Interface promises that used to live in this file (theme wiring,
// animation bans, autopilot default, tool catalog) moved to ui-contract.test.mjs,
// which owns them; nothing here reads CSS or JSX.
//
// The geometry contract below is the executable form of what the user rejected:
// a 30 m² brief answered with 40 m² of rooms on a 30 m² plate ("بازده ۱۱۴٪"), a
// 30 m² plot answered with a 67.5 m² plate while the honesty line claimed 18 m²,
// an 8 m plot split into "2 bays" (a 4 × 1.9 m grid), and an 1800 m² residential
// brief answered with 93 bedrooms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(appRoot, '..', '..');
const require = createRequire(import.meta.url);
const { designFromSpec, groupRooms, summarize } = require(path.join(repo, 'revit-design-mcp', 'src', 'design.js'));

const spec = (over = {}) => ({ type: 'tower', areaM2: 8000, floors: 17, rooms: [{ key: 'office', count: 8, area: 14 }], lang: 'en', style: [], ...over });

test('groupRooms collapses identical rooms and keeps distinct ones separate', () => {
  const grouped = groupRooms([
    { key: 'office', name: 'Office', nameFa: 'دفتر', area: 14 },
    { key: 'office', name: 'Office', nameFa: 'دفتر', area: 14 },
    { key: 'office', name: 'Office', nameFa: 'دفتر', area: 14 },
    { key: 'corridor', name: 'Corridor', nameFa: 'راهرو', area: 30 },
    { key: 'lobby', name: 'Lobby', nameFa: 'لابی', area: 24 },
  ]);
  const office = grouped.find((g) => g.key === 'office');
  assert.equal(office.count, 3);
  assert.equal(office.totalArea, 42);
  assert.equal(grouped.length, 2, 'corridor is circulation, not a program group');
});

test('a tower brief produces a compact, internally consistent, reproducible summary', () => {
  const c = designFromSpec(spec(), { seed: 7079 });
  const mix = c.summary.programMix;
  assert.ok(mix.length > 0 && mix.length < 25, 'the program mix is grouped, not one row per room');
  const total = mix.reduce((s, g) => s + g.totalArea, 0);
  assert.ok(Math.abs(total - c.summary.totals.net) < 1, 'grouped areas add up to the net total');
  assert.ok(c.summary.totals.efficiency > 40 && c.summary.totals.efficiency <= 100, 'efficiency is a sane percentage');
  assert.ok(c.summary.core.stairs >= 1, 'core reports stairs');
  assert.ok(c.summary.spans.x > 0 && c.summary.spans.y > 0, 'spans present');
  assert.equal(typeof c.summary.facadeParams.glazingPct, 'number');
  assert.deepEqual(designFromSpec(spec(), { seed: 7079 }).summary.totals, c.summary.totals, 'same seed → same totals');
});

test('a villa brief carries a per-floor schedule and the zoning note', () => {
  const c = designFromSpec(spec({ type: 'villa', areaM2: 250, floors: 2, rooms: [], lang: 'fa' }), { seed: 7 });
  assert.equal(c.summary.perFloor.length, 2);
  for (const f of c.summary.perFloor) {
    assert.equal(typeof f.net, 'number');
    assert.equal(typeof f.efficiency, 'number');
  }
  assert.match(c.summary.zoningNote.fa, /جانمایی|عمودی/);
});

// One table, the whole geometric contract. Each row is a real brief the engine
// must answer with geometry that is possible on its plot, numbers that agree with
// the drawing, and — when the brief does not fit — a stated, quantified shortfall.
test('a brief is answered with buildable geometry, and the numbers agree', async (t) => {
  const cases = [
    // label, spec, conflicts ('none' | 'some'), ceiling for gross floor area (m²)
    ['the reported 30 m² plot', { type: 'office', siteAreaM2: 30, floors: 1 }, 'some', 18],
    ['250 m² plot, 1 floor', { type: 'office', siteAreaM2: 250, floors: 1 }, 'some', 150],
    ['1000 m² plot, 3 floors', { type: 'office', siteAreaM2: 1000, floors: 3 }, 'none', 1800],
    ['1000 m² plot, 1-floor villa', { type: 'villa', siteAreaM2: 1000, floors: 1 }, 'none', 600],
    ['300 m² request, 2 floors', { type: 'office', areaM2: 300, floors: 2 }, 'none', 300],
    ['120 m² plot, 2 floors', { type: 'mixed', siteAreaM2: 120, floors: 2 }, 'none', 144],
    ['30 m² request, 1 floor', { type: 'villa', areaM2: 30, floors: 1 }, 'some', 30],
    ['8000 m² tower, no plot', spec(), 'none', 8000],
  ];

  for (const [label, s, conflicts, grossCeil] of cases) {
    await t.test(label, () => {
      const concept = designFromSpec(s, { seed: 3 });
      const { envelope } = concept;
      const { totals } = summarize(concept);
      const plate = envelope.w * envelope.d;

      // 1. Floors never exceed the request or the plot (+1 m² absorbs the 0.1 m rounding).
      assert.ok(totals.gross <= grossCeil + 1, `${label}: ${totals.gross} m² of floors for a ${grossCeil} m² ceiling`);

      // 2. Net can never exceed the floor it sits on, and efficiency is a real
      //    percentage of a plate, not a ratio that reads 114%.
      assert.ok(totals.net <= totals.gross, `${label}: net ${totals.net} > gross ${totals.gross}`);
      assert.ok(totals.net + totals.circ <= totals.gross, `${label}: net + circulation exceeds gross`);
      assert.ok(totals.efficiency > 0 && totals.efficiency <= 100, `${label}: efficiency ${totals.efficiency}%`);

      // 3. Every room sits inside its own plate.
      for (const floor of concept.floors) {
        const placed = floor.rooms.filter((r) => r.key !== 'corridor');
        assert.ok(placed.reduce((sum, r) => sum + r.area, 0) <= plate + 0.2, `${label}: a floor holds more rooms than its plate`);
        for (const r of floor.rooms) {
          assert.ok(r.x >= -0.01 && r.y >= -0.01, `${label}: ${r.name} starts outside the plate`);
          assert.ok(r.x + r.w <= envelope.w + 0.01 && r.y + r.h <= envelope.d + 0.01, `${label}: ${r.name} overflows the plate`);
        }
      }

      // 4. A plate is a building, not a sliver — unless the plot/request forces it,
      //    in which case a conflict names it.
      if (Math.min(envelope.w, envelope.d) < 3.6) {
        assert.ok(concept.summary.conflicts.length > 0, `${label}: a sub-minimum plate was shipped silently`);
      }

      // 5. What the brief lost is stated once, with numbers, in both languages.
      assert.equal(
        concept.summary.conflicts.length > 0, conflicts === 'some',
        `${label}: expected ${conflicts} conflicts, got ${JSON.stringify(concept.summary.conflicts.map((c) => c.en))}`,
      );
      for (const c of concept.summary.conflicts) {
        assert.match(c.en + c.fa, /m2|م²/, `${label}: a conflict without a number: ${c.en}`);
        assert.ok(c.fa !== c.en, `${label}: the Persian conflict text is missing`);
      }

      // 6. Reductions are a diff against the brief: every row is quantified.
      for (const r of concept.reduced) {
        assert.ok(['dropped', 'count', 'shrunk'].includes(r.action), `${label}: unknown reduction ${r.action}`);
        assert.ok(r.askedCount >= 1, `${label}: a reduction without the asked count`);
        if (r.action === 'shrunk') assert.ok(r.to < r.from, `${label}: ${r.key} "shrunk" to a larger size`);
        if (r.action === 'dropped') assert.equal(r.gotCount, 0, `${label}: a dropped space with rooms left`);
      }
      if (concept.reduced.length) {
        const f = concept.feasibility;
        assert.ok(f.minGrossForFullBriefM2 > 0, `${label}: a reduction without the minimum the full brief needs`);
        if (f.buildableGrossM2) {
          assert.ok(f.minGrossForFullBriefM2 >= f.buildableGrossM2, `${label}: feasibility says the brief fits while rooms were dropped`);
        }
      }
    });
  }
});

// The exact case the user refused, asserted by its numbers: a 30 m² plot may not
// produce more than 18 m² of floors, and the message must be actionable.
test('a plot caps the building, and the shortfall names the way out', () => {
  const c = designFromSpec({ type: 'office', siteAreaM2: 30, floors: 1, seed: 5 });
  const { totals } = summarize(c);
  const plate = c.envelope.w * c.envelope.d;
  assert.ok(plate <= 30 * 0.6 + 0.1, `30 m² plot produced a ${plate} m² plate`);
  assert.ok(totals.gross <= 30 * 0.6 + 1, `30 m² plot produced ${totals.gross} m² of floors`);
  const f = c.feasibility;
  assert.ok(f.minGrossForFullBriefM2 > f.buildableGrossM2, 'the brief really does not fit');
  assert.ok(f.floorsNeededForFullBrief >= 1 && f.plotNeededForFullBriefM2 >= 30, 'the way out is quantified');
  assert.match(c.summary.conflicts[0].en, /m2/, 'the conflict carries numbers');
});

test('the summary survives the MCP stdio boundary', () => {
  const input = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } } }),
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'preview_design', arguments: { prompt: 'office tower 8000 m2 17 floors', seed: 7079 } } }),
  ].join('\n') + '\n';
  const out = execFileSync('node', [path.join(repo, 'revit-design-mcp', 'src', 'index.js')], { input, encoding: 'utf-8', timeout: 30000 });
  const reply = out.split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .find((m) => m && m.id === 2);
  assert.ok(reply, 'tools/call response received');
  const payload = JSON.parse(reply.result.content[0].text);
  const mix = payload.concept.summary.programMix;
  assert.ok(mix.length >= 1 && mix.length < 30, 'no per-room spam through the MCP boundary');
});
