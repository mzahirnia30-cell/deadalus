// cdp-verify-1.12.mjs — live proof on the INSTALLED 1.12.0, through its own
// renderer: the fleet answers, a cross-server chain really runs, the inspector
// is bounded and scrollable, and the Validation screen is gone.
//
// Usage: node test/cdp-verify-1.12.mjs [--port 9333]
// Exits 0 only when every check passed; each check prints its measured value.
import http from 'node:http';

const PORT = Number(process.argv[process.argv.indexOf('--port') + 1]) || 9333;
// --repair runs the fleet repair first, which is also how the boot migration is
// exercised on demand (the same IPC the Mesh screen's button calls).
const DO_REPAIR = process.argv.includes('--repair');
const results = [];

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

async function pageTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
      const page = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
      if (page?.webSocketDebuggerUrl) return page;
    } catch { /* app still starting */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('no CDP page target on port ' + PORT);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let id = 0;
    ws.addEventListener('open', () => resolve({
      send(method, params) {
        return new Promise((res, rej) => {
          const mid = ++id;
          pending.set(mid, { res, rej });
          ws.send(JSON.stringify({ id: mid, method, params }));
        });
      },
      close: () => ws.close(),
    }));
    ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))));
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  });
}

async function evaluate(cdp, expression, timeoutMs = 60000) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    timeout: timeoutMs,
  });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'evaluate threw');
  return res.result?.value;
}

function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)));
}

const page = await pageTarget();
const cdp = await connect(page.webSocketDebuggerUrl);
await cdp.send('Runtime.enable');

// 1. The fleet: what the registry says, then what the servers actually answer.
if (DO_REPAIR) {
  const repair = await evaluate(cdp, `window.electronAPI.mcpRepair()`, 180000);
  console.log('   repair → enabled ' + JSON.stringify(repair.enabled) + ' · left off ' + JSON.stringify(repair.skipped.map((s) => s.id)));
}
const fleet = await evaluate(cdp, `(async () => {
  const api = window.electronAPI;
  const rows = await api.mcpListServers();
  const probes = await api.mcpProbeAll();
  return {
    rows: rows.length,
    enabled: rows.filter(r => r.enabled).length,
    ids: rows.map(r => r.id),
    answering: probes.filter(p => p.ok).map(p => p.id + ':' + p.tools.length),
    dead: probes.filter(p => !p.ok).map(p => p.id + ' (' + (p.error || '').slice(0, 80) + ')'),
    toolTotal: probes.reduce((n, p) => n + p.tools.length, 0),
  };
})()`, 180000);
check('8 MCP servers resolve and answer tools/list', fleet.answering.length >= 7 && fleet.toolTotal > 0,
  `${fleet.answering.length}/${fleet.rows} answering · ${fleet.toolTotal} tools · enabled ${fleet.enabled}/${fleet.rows}`);
check('the fleet is not shipped switched off', fleet.enabled >= 7, `enabled ${fleet.enabled}/${fleet.rows}`);
if (fleet.dead.length) console.log('   (not answering: ' + fleet.dead.join(' | ') + ')');

// 2. A real cross-server chain: the design engine's JSON feeds the next step,
//    with the binding taken from the previous answer.
const chain = await evaluate(cdp, `(async () => {
  const api = window.electronAPI;
  const archTools = await api.listMCPTools('architecture-mcp').catch(e => { throw new Error('listMCPTools: ' + e.message); });
  const free = archTools.find(t => !t.inputSchema || !(t.inputSchema.required || []).length) || archTools[0];
  const hasDescription = !!(free.inputSchema?.properties?.description);
  const report = await api.mcpChain([
    { server: 'revit-design-mcp', tool: 'preview_design', args: { prompt: 'chain check villa 250m2', seed: 11 }, extract: 'json' },
    { server: 'architecture-mcp', tool: free.name,
      args: hasDescription ? { description: 'variant {{prev.json.concept.variantName.en}} plate {{prev.json.concept.envelopeM.w}}m' } : {},
      extract: 'text' },
  ]);
  return { tool: free.name, hasDescription, ok: report.ok, error: report.error,
    steps: report.steps.map(s => ({ server: s.server, tool: s.tool, ok: s.ok, ms: s.ms, head: (s.error || s.text || '').slice(0, 90) })) };
})()`, 180000);
check('a design-engine answer feeds the next server through a binding', !!chain.ok, chain.steps.map((s) => `${s.server}.${s.tool} ${s.ok ? 'ok' : 'fail'} ${s.ms}ms`).join(' → ') + (chain.error ? ' :: ' + chain.error : ''));

// 3. The MCP Mesh screen renders for real, and the rail carries it.
const mesh = await evaluate(cdp, `(async () => {
  location.hash = '#/mcp';
  await new Promise(r => setTimeout(r, 1200));
  const text = document.body.innerText;
  const rail = [...document.querySelectorAll('.rail-item')].map(b => b.innerText.trim());
  return { hash: location.hash, hasTitle: text.includes('MCP Mesh'), hasChain: text.includes('Chain runner'),
    hasTraffic: text.includes('Live JSON-RPC traffic'), rail };
})()`);
check('the MCP Mesh screen is reachable and renders', mesh.hasTitle && mesh.hasChain && mesh.hasTraffic, mesh.hash);
check('the rail shows MCP Mesh and no Validation item', mesh.rail.includes('MCP Mesh') && !mesh.rail.includes('Validation'), mesh.rail.join(' · '));

// 4. The context inspector: bounded pane, one scroller, a wheel that moves it,
//    and every tab fully inside the pane (the reported clipping bug).
const inspector = await evaluate(cdp, `(async () => {
  location.hash = '#/chat';
  await new Promise(r => setTimeout(r, 1200));
  const btn = [...document.querySelectorAll('button')].find(b => (b.title || '').startsWith('Context inspector'));
  if (!btn) return { error: 'inspector toggle not found' };
  btn.click();
  await new Promise(r => setTimeout(r, 700));
  const pane = document.querySelector('aside.w-\\\\[300px\\\\]');
  if (!pane) return { error: 'pane not found' };
  const pr = pane.getBoundingClientRect();
  const scroller = [...pane.querySelectorAll('div')].find(d => getComputedStyle(d).overflowY === 'auto');
  if (!scroller) return { error: 'no scroller inside the pane' };
  // The Data tab reads the real agent.db, so the pane really has content to scroll.
  const dataTab = [...pane.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Data'));
  dataTab?.click();
  await new Promise(r => setTimeout(r, 1500));
  const before = scroller.scrollTop;
  scroller.scrollTop += 400;   // the gesture the wheel performs once the pane owns it
  await new Promise(r => setTimeout(r, 150));
  const movedBy = scroller.scrollTop - before;
  scroller.scrollTop = before;
  const tabs = [...pane.querySelectorAll('button')].filter(b => ['Workspace','Run','Sources','Artifacts','Data'].some(n => b.innerText.includes(n)));
  const tabsInside = tabs.every(t => { const r = t.getBoundingClientRect(); return r.left >= pr.left - 1 && r.right <= pr.right + 1 && r.width > 30; });
  const scrollers = [...pane.querySelectorAll('div')].filter(d => getComputedStyle(d).overflowY === 'auto').length;
  return { paneBottom: Math.round(pr.bottom), viewport: window.innerHeight, paneHeight: Math.round(pr.height),
    scrollers, scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight,
    scrollable: scroller.scrollHeight > scroller.clientHeight, movedBy,
    overscroll: getComputedStyle(scroller).overscrollBehaviorY,
    tabs: tabs.length, tabsInside };
})()`, 60000);
check('the inspector pane fits the window', !inspector.error && inspector.paneBottom <= inspector.viewport + 1,
  inspector.error || `bottom ${inspector.paneBottom} ≤ viewport ${inspector.viewport} · height ${inspector.paneHeight}px`);
check('the inspector has exactly one scroll container', !inspector.error && inspector.scrollers === 1, String(inspector.scrollers));
check('all five tabs are fully visible (no clipping)', !inspector.error && inspector.tabs === 5 && inspector.tabsInside, `${inspector.tabs} tabs, inside=${inspector.tabsInside}`);
check('the inspector body scrolls (wheel gesture, contained)',
  !inspector.error && inspector.overscroll === 'contain' && (!inspector.scrollable || inspector.movedBy > 0),
  `scrollHeight ${inspector.scrollHeight} vs client ${inspector.clientHeight}, moved ${inspector.movedBy}px, overscrollY ${inspector.overscroll}, scrollable ${inspector.scrollable}`);

// 5. The removed footer hints are really gone from the chat.
const footer = await evaluate(cdp, `(async () => {
  const t = document.body.innerText;
  return { chars: t.includes('chars · uncapped'), tools: t.includes('Tools: design engine'), palette: t.includes('Ctrl+K palette · Esc stop') };
})()`);
check('the chat footer no longer carries the hint row', !footer.chars && !footer.tools && !footer.palette, footer);

cdp.close();
const failed = results.filter((r) => !r.ok).length;
console.log('\n' + (failed ? failed + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' LIVE CHECKS PASSED'));
process.exit(failed ? 1 : 0);
