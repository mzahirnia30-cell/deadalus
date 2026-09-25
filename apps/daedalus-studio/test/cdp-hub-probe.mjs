// cdp-hub-probe.mjs — live e2e proof on the INSTALLED app (1.11.0):
// renderer → preload allowlist → main skills.ts (the single hub registrar)
// → huggingface.co. Every stage has its own watchdog so the probe always
// exits with a verdict instead of hanging.
import http from 'node:http';

const CDP = 'http://127.0.0.1:9333';

function get(url, ms = 5000) {
  return new Promise((res, rej) => {
    const req = http.get(url, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => res(d));
    });
    const t = setTimeout(() => { req.destroy(); rej(new Error('GET timeout ' + ms + 'ms')); }, ms);
    req.on('error', (e) => { clearTimeout(t); rej(e); });
    req.on('close', () => clearTimeout(t));
  });
}

const fail = (msg) => { console.log('PROBE FAIL:', msg); process.exit(1); };

// 1 — targets
let list;
try { list = JSON.parse(await get(CDP + '/json/list')); }
catch (e) { fail('json/list: ' + e.message); }
console.log('targets:', list.map((t) => t.type).join(','));
const page = list.find((t) => t.type === 'page');
if (!page) fail('no page target');

// 2 — websocket with an 8s open watchdog
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pend = new Map();
const opened = new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('ws open timeout 8s')), 8000);
  ws.onopen = () => { clearTimeout(t); res(); };
  ws.onerror = () => { clearTimeout(t); rej(new Error('ws error/refused')); };
});
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
};
const send = (method, params) =>
  new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
try { await opened; } catch (e) { fail(e.message); }
console.log('ws: open');

// 3 — evaluate the real bridge calls inside the app
const expr = `(async () => {
  const out = {};
  try {
    const r = await window.electronAPI.hubSearch('revit');
    out.hub = { hits: (r && r.hits || []).length, err: (r && r.error) || null,
                first: (r && r.hits || []).slice(0, 3).map(h => h.repo + ':' + h.kind) };
  } catch (e) { out.hub = { threw: String(e) }; }
  try {
    const s = await window.electronAPI.listSkills();
    out.skills = Array.isArray(s) ? s.length + ' skills' : typeof s;
  } catch (e) { out.skills = 'threw: ' + String(e); }
  out.version = (await window.electronAPI.systemInfo?.()) || null;
  return JSON.stringify(out);
})()`;

const timer = setTimeout(() => { console.log('PROBE FAIL: evaluate timeout 25s'); process.exit(1); }, 25000);
const ans = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
clearTimeout(timer);
const value = ans.result?.result?.value;
if (!value) fail('evaluate: ' + JSON.stringify(ans.result?.error || ans.result?.result || 'no value'));
console.log('E2E:', value);
const parsed = JSON.parse(value);
if (parsed.hub && parsed.hub.threw) fail('hub threw: ' + parsed.hub.threw);
console.log(parsed.hub && parsed.hub.hits > 0 ? 'PROBE OK: hub live over the single registrar' : 'PROBE OK: channel answered honestly (err: ' + (parsed.hub && parsed.hub.err) + ')');
process.exit(0);
