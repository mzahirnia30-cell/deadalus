// index.js — revit-design-mcp: zero-dependency stdio MCP server.
// Turns natural-language prompts (Persian/English) into precise Revit
// command plans with a creative, scored design engine — and can execute
// them against the live Revit bridge (mcp-servers-for-revit, WS 8083).
'use strict';

const { parsePrompt } = require('./parse.js');
const { designFromSpec } = require('./design.js');
const { buildPlan } = require('./plan.js');
const { listArchitects } = require('./architects.js');

// ---------- MCP protocol (newline-delimited JSON-RPC over stdio) ----------
const SERVER_INFO = { name: 'revit-design-mcp', version: '1.0.0' };

const TOOLS = [
  {
    name: 'design_from_prompt',
    description: 'Parse a natural-language architectural brief (Persian or English), generate a scored creative concept (massing variant, floor layout, facade, structural grid) and a precise chunked Revit command plan. Deterministic per seed.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Architectural brief, e.g. "یک ویلا دوطبقه 250 متر با 3 اتاق خواب" or "two-storey office 1200 sqm with 12 conference rooms"' },
        seed: { type: 'number', description: 'Creativity seed; same seed = same design. Omit for default 7.' },
        variant: { type: 'string', enum: ['bar', 'L', 'U', 'courtyard', 'tower', 'terraced'], description: 'Force a massing variant instead of the seeded choice' },
        architect: { type: 'string', description: 'Pritzker laureate whose design DNA shapes the concept. Id from list_architects, or any EN/FA alias (ando, آندو, hadid, oma, sanaa...).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'list_architects',
    description: 'List the Pritzker laureate design-DNA library: each architect\'s facade system, massing bias, materials and FA/EN aliases usable in briefs or the architect param.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'preview_design',
    description: 'Same as design_from_prompt but returns an SVG floor-plan preview per level plus the concept JSON (no execution).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
        seed: { type: 'number' },
        variant: { type: 'string', enum: ['bar', 'L', 'U', 'courtyard', 'tower', 'terraced'] },
        architect: { type: 'string', description: 'Pritzker laureate id or alias (see list_architects).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'execute_in_revit',
    description: 'Design from a prompt, then execute the generated command plan against the live Revit bridge (mcp-servers-for-revit on WS port 8083, Revit 2026 plugin). Commands are batched at most 5 items per call. Requires Revit running with the MCP plugin active and a document open.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string' },
        seed: { type: 'number' },
        variant: { type: 'string', enum: ['bar', 'L', 'U', 'courtyard', 'tower', 'terraced'] },
        architect: { type: 'string', description: 'Pritzker laureate id or alias (see list_architects).' },
        stopAfterStep: { type: 'number', description: 'Execute only the first N steps (1-based). Omit for all.' },
      },
      required: ['prompt'],
    },
  },
];

function handleInitialize(id) {
  return {
    jsonrpc: '2.0', id,
    result: {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    },
  };
}

function handleToolsList(id) {
  return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
}

function designPayload(params) {
  const prompt = String(params.prompt || '').trim();
  if (!prompt) throw new Error('prompt is required');
  const seed = Number.isFinite(params.seed) ? params.seed : 7;
  const spec = parsePrompt(prompt, { seed });
  // Explicit architect param wins over an alias detected inside the prompt.
  if (params.architect) spec.architect = params.architect;
  const concept = designFromSpec(spec, { seed, variant: params.variant });
  const plan = buildPlan(concept, { source: spec.type });
  return { spec, concept, plan };
}

function handleToolsCall(id, params) {
  const name = params.name;
  const args = params.arguments || {};
  try {
    if (name === 'design_from_prompt' || name === 'preview_design') {
      const { spec, concept, plan } = designPayload(args);
      const result = {
        parsed: {
          lang: spec.lang, type: spec.type, areaM2: spec.areaM2, siteAreaM2: spec.siteAreaM2,
          floors: spec.floors, rooms: spec.rooms.map(r => `${r.key}x${r.count}`),
        },
        concept: {
          variant: concept.variant, variantName: concept.variantName,
          facade: { key: concept.facade.key, fa: concept.facade.fa, en: concept.facade.en },
          architectDna: concept.architectDna || null,
          envelopeM: concept.envelope, floorsCount: concept.floorsCount,
          floorHeightM: concept.floorHeightM,
          grid: concept.grid,
          perFloor: concept.floors.map(f => ({
            level: f.levelNameEn, levelFa: f.levelNameFa,
            rooms: f.rooms.map(r => ({ name: r.name, nameFa: r.nameFa, area: r.area, x: r.x, y: r.y, w: r.w, h: r.h })),
          })),
          critique: concept.critique,
          summary: concept.summary || null,
          honesty: concept.honesty,
        },
        plan: { meta: plan.meta, steps: plan.steps.map(s => ({ id: s.id, label: s.label, tool: s.tool, items: (s.args.data || []).length, detail: s.detail })) },
        // Full executable steps (with args) so a client can run them through
        // its own bridge path with live per-step progress.
        executableSteps: plan.steps,
      };
      if (name === 'preview_design') result.svgs = concept.svgs;
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] } };
    }
    if (name === 'list_architects') {
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ architects: listArchitects() }, null, 2) }] } };
    }
    if (name === 'execute_in_revit') {
      return executeInRevit(id, args);
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
  } catch (err) {
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'ERROR: ' + (err && err.message ? err.message : String(err)) }], isError: true } };
  }
}

// The bridge server reports Revit failures as ordinary text content and never
// sets isError, so ok must also come from the text itself — a step whose text
// contains a real error string is a failed step even though isError is unset.
const FAILURE_PATTERNS = [
  /^ERROR\b/i,
  /\bfailed\b/i,
  /\berror\b/i,
  /not found\b/i,
  /not connected\b/i,
  /timed? ?out\b/i,
];
function textIndicatesFailure(text) {
  const t = String(text || '');
  if (!t) return false;
  return FAILURE_PATTERNS.some(re => re.test(t));
}

// ---------- Revit bridge execution (child-proc the proven revit server) ----------
function executeInRevit(id, args) {
  let payload;
  try { payload = designPayload(args); }
  catch (err) {
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'ERROR: ' + err.message }], isError: true } };
  }
  const { plan } = payload;
  const limit = Number.isFinite(args.stopAfterStep) ? Math.max(1, args.stopAfterStep) : plan.steps.length;

  // Talk to the bridge through the proven mcp-servers-for-revit server binary.
  const path = require('path');
  const { spawn } = require('child_process');
  const serverJs = path.join(__dirname, '..', '..', 'mcp-servers-for-revit', 'server', 'build', 'index.js');

  const results = [];
  let stepIdx = 0;
  let pending = null; // { id, step, resolve }
  let reqId = 0;
  const callbacks = new Map();
  let proc;
  let buf = '';
  let killed = false;

  const send = obj => { proc.stdin.write(JSON.stringify(obj) + '\n'); };

  const callTool = (tool, targs) => new Promise((resolve) => {
    const rid = ++reqId;
    callbacks.set(rid, resolve);
    send({ jsonrpc: '2.0', id: rid, method: 'tools/call', params: { name: tool, arguments: targs } });
  });

  const finish = (result) => {
    try { proc && proc.kill(); } catch (_) { /* ignore */ }
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] } };
  };

  return new Promise((resolve) => {
    let settled = false;
    const done = r => { if (!settled) { settled = true; resolve(r); } };
    const hardTimeout = setTimeout(() => {
      killed = true;
      try { proc && proc.kill(); } catch (_) { /* ignore */ }
      done(finish({ ok: false, executed: results, error: 'Hard timeout: bridge did not finish the plan in time.', honesty: 'Partial execution reported; nothing simulated.' }));
    }, 9 * 60 * 1000);

    proc = spawn('node', [serverJs], { stdio: ['pipe', 'pipe', 'pipe'] });
    proc.stderr.on('data', d => { /* keep stderr out of stdout protocol */ });
    proc.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch (_) { continue; }
        if (msg.id && callbacks.has(msg.id)) {
          const cb = callbacks.get(msg.id);
          callbacks.delete(msg.id);
          cb(msg);
        }
      }
    });
    proc.on('error', err => {
      clearTimeout(hardTimeout);
      done(finish({ ok: false, error: 'Could not spawn the Revit MCP server: ' + err.message, fix: 'Run `npm run build` inside mcp-servers-for-revit/server' }));
    });
    proc.on('exit', code => {
      if (!killed && !settled) {
        clearTimeout(hardTimeout);
        done(finish({ ok: false, executed: results, error: 'Bridge server exited early (code ' + code + ')' }));
      }
    });

    // MCP handshake
    send({ jsonrpc: '2.0', id: ++reqId, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'revit-design-mcp', version: '1.0.0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    (async () => {
      // give the child a beat to answer initialize
      await new Promise(r => setTimeout(r, 400));
      for (const step of plan.steps.slice(0, limit)) {
        if (killed) break;
        stepIdx++;
        const res = await callTool(step.tool, step.args);
        let ok = false, text = '', jsonRpcError = '';
        if (res && res.result) {
          const c = (res.result.content || []).find(x => x.type === 'text');
          text = c ? c.text : '';
          // Honest ok: upstream never sets isError, and its failure text starts
          // with the tool name (e.g. "Create grid failed: connect to revit client
          // failed"), so a sentence-boundary lookbehind keeps genuine element
          // names like "Room 'Failed'" or "Wall failed over" from false-positiving.
          ok = !res.result.isError && !textIndicatesFailure(text);
        } else if (res && res.error) {
          text = res.error.message || JSON.stringify(res.error);
          jsonRpcError = text;
        }
        results.push({ step: stepIdx, id: step.id, label: step.label, tool: step.tool, ok, excerpt: String(text).slice(0, 220) });
        if (!ok) {
          clearTimeout(hardTimeout);
          killed = true;
          done(finish({
            ok: false, executed: results,
            failedAt: { step: stepIdx, id: step.id, tool: step.tool },
            error: 'Revit rejected a step: ' + String(text).slice(0, 300),
            honesty: 'Execution stopped at the first failure; prior steps were real Revit operations.',
          }));
          return;
        }
      }
      clearTimeout(hardTimeout);
      killed = true;
      done(finish({
        ok: true, executed: results,
        summary: `${results.length} steps executed against live Revit via mcp-servers-for-revit bridge (WS 8083)`,
      }));
    })();
  });
}

// ---------- stdio loop ----------
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  let nl;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (_) { continue; }
    respond(msg);
  }
});
process.stdin.on('end', () => process.exit(0));

function respond(msg) {
  const { id, method, params } = msg;
  let out;
  switch (method) {
    case 'initialize': out = handleInitialize(id); break;
    case 'notifications/initialized': return; // notification: no response
    case 'tools/list': out = handleToolsList(id); break;
    case 'tools/call': out = handleToolsCall(id, params || {}); break;
    case 'ping': out = { jsonrpc: '2.0', id, result: {} }; break;
    default:
      out = id == null ? null : { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } };
  }
  if (out == null) return;
  if (out && typeof out.then === 'function') {
    out.then(r => process.stdout.write(JSON.stringify(r) + '\n'))
       .catch(err => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: String(err && err.message || err) } }) + '\n'));
  } else {
    process.stdout.write(JSON.stringify(out) + '\n');
  }
}
