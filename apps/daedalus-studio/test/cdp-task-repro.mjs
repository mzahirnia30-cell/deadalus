// cdp-task-repro.mjs — the task-list placement, reproduced for REAL.
//
// Report: "the task display appears inside the chat area". The rail only exists
// while a task run has tasks, so this script drives a tiny REAL (Plan-mode) run
// through the UI and measures where the list actually lands. It never injects
// fake state. It uses a fresh conversation so the user's own thread is untouched.
//
// Usage: node test/cdp-task-repro.mjs [--port 9333]
// Exit 0 only when the rail appeared and the measured layout holds.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const SHOTS = path.join(here, '.audit');
fs.mkdirSync(SHOTS, { recursive: true });
const PORT = Number(process.argv[process.argv.indexOf('--port') + 1]) || 9333;
const results = [];

function getJson(u) {
  return new Promise((resolve, reject) => {
    http.get(u, (res) => {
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

function connect(u) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(u);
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
    expression, awaitPromise: true, returnByValue: true, timeout: timeoutMs,
  });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || 'evaluate threw');
  return res.result?.value;
}

function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)));
}

async function shot(cdp, name) {
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(SHOTS, name + '.png');
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  console.log('   shot → ' + file);
  return file;
}

const page = await pageTarget();
const cdp = await connect(page.webSocketDebuggerUrl);
await cdp.send('Runtime.enable');
await cdp.send('Page.enable');
// ── 1 — a fresh conversation (the user's own thread is untouched) ────────────
const made = await evaluate(cdp, `(async () => {
  location.hash = '#/chat';
  await new Promise(r => setTimeout(r, 1200));
  const btn = [...document.querySelectorAll('button')].find(b => /new chat/i.test(b.textContent.trim()));
  if (!btn) return { error: 'new chat button not found' };
  btn.click();
  await new Promise(r => setTimeout(r, 1000));
  return { title: document.querySelector('.chat-workspace h1')?.textContent.trim() || null };
})()`);
console.log('new conversation → ' + JSON.stringify(made));

// ── 2 — task mode: Plan (the fastest path that still produces a task list) ───
const mode = await evaluate(cdp, `(async () => {
  const chip = [...document.querySelectorAll('[aria-label="Task mode"] button')].find(b => b.textContent.trim() === 'Plan');
  if (!chip) return { error: 'Plan chip not found' };
  chip.click();
  await new Promise(r => setTimeout(r, 400));
  const armed = [...document.querySelectorAll('[aria-label="Task mode"] button')]
    .filter(b => b.className.includes('bg-surface-900')).map(b => b.textContent.trim());
  return { armed };
})()`);
console.log('task mode → ' + JSON.stringify(mode));

// ── 3 — type the brief the way React sees it, then Send ──────────────────────
const sent = await evaluate(cdp, `(async () => {
  const ta = document.querySelector('.chat-workspace textarea');
  if (!ta) return { error: 'textarea not found' };
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, 'تست نمایش لیست تسک: فقط یک پلن کوتاه برای یک اتاق ۳ در ۴ متر بده.');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 350));
  const send = [...document.querySelectorAll('button')].find(b => /^send$/i.test(b.textContent.trim()));
  if (!send) return { error: 'send button not found' };
  const disabled = send.disabled;
  send.click();
  return { typed: ta.value.length, disabled };
})()`);
console.log('send → ' + JSON.stringify(sent));
await new Promise(r => setTimeout(r, 2000));
await shot(cdp, '8-task-sent');

// ── 4 — wait for the rail, then measure where it really sits ─────────────────
const measure = `(() => {
  const rail = document.querySelector('.os-taskrail');
  if (!rail) return null;
  const r = rail.getBoundingClientRect();
  const divs = [...document.querySelectorAll('.chat-workspace div')];
  const scroller = divs.find(d => d.style && d.style.fontSize && getComputedStyle(d).overflowY === 'auto');
  const sr = scroller ? scroller.getBoundingClientRect() : null;
  const ta2 = document.querySelector('.chat-workspace textarea');
  const composer = ta2 ? ta2.closest('[class*="border-t"]') : null;
  const cr = composer ? composer.getBoundingClientRect() : null;
  return {
    items: rail.querySelectorAll('li').length,
    first: [...rail.querySelectorAll('li')].slice(0, 4).map(li => (li.textContent || '').trim().slice(0, 70)),
    rail: { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width) },
    scroller: sr ? { left: Math.round(sr.left), top: Math.round(sr.top), bottom: Math.round(sr.bottom) } : null,
    composerTop: cr ? Math.round(cr.top) : null,
    insideScroller: scroller ? scroller.contains(rail) : null,
    siblingOfScroller: scroller ? rail.parentElement === scroller.parentElement : null,
  };
})()`;
let rail = null;
for (let i = 0; i < 90; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  rail = await evaluate(cdp, measure);
  if (rail) break;
}
if (rail) {
  console.log('rail measured → ' + JSON.stringify(rail));
  check('the task rail appeared during a real run', true, `items=${rail.items}`);
  check('the task rail is NOT inside the messages scroller', rail.insideScroller === false, `insideScroller=${rail.insideScroller}`);
  check('the task rail is a sibling column beside the messages', rail.siblingOfScroller === true, `siblingOfScroller=${rail.siblingOfScroller}`);
  check('the task rail does not overlap the messages column', !rail.scroller || rail.rail.right <= rail.scroller.left + 1, `rail right ${rail.rail.right} vs scroller left ${rail.scroller?.left}`);
  check('the task rail does not overlap the composer', !rail.scroller || !rail.composerTop || rail.rail.bottom <= rail.composerTop + 1, `rail bottom ${rail.rail.bottom} vs composer top ${rail.composerTop}`);
  await shot(cdp, '9-task-rail');
  await new Promise((r) => setTimeout(r, 6000));
  await shot(cdp, '10-task-rail-later');
} else {
  const texte = await evaluate(cdp, `document.body.innerText.slice(0, 700)`);
  console.log('no rail after 180s — chat says:\n' + texte);
  check('the task rail appeared during a real run', false, 'no .os-taskrail after 180s');
  await shot(cdp, '9-task-timeout');
}

cdp.close();
const failed = results.filter((r) => !r.ok).length;
console.log('\n' + (failed ? failed + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' CHECKS PASSED'));
process.exit(failed ? 1 : 0);
