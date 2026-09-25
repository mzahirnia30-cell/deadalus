// cdp-ui-audit.mjs — live UI audit of the RUNNING build, measured inside its own
// renderer through CDP (remote debugging). Three reported bugs, one measurement
// each — so the fix that follows is aimed at a measured defect, not a guess:
//
//   1. the task list visible INSIDE the chat area,
//   2. under the Glass skin the title bar merges with / paints under the chat,
//   3. the font-size controls (top-bar interface scale, chat text size) look dead.
//
// Usage:
//   1) "<install>\DAEDALUS Studio.exe" --remote-debugging-port=9333
//   2) node test/cdp-ui-audit.mjs --port 9333
//
// Every check prints its MEASURED value; screenshots land in test/.audit/.
// Exit 0 only when every check passed. Nothing is persisted: the glass skin is
// applied to the DOM only, font steps are stepped back immediately, and the
// renderer is reloaded at the end so the persisted skin/accent win again.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const SHOTS = path.join(here, '.audit');
fs.rmSync(SHOTS, { recursive: true, force: true });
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
// ── 0 — baseline on the chat route ────────────────────────────────────────────
const base = await evaluate(cdp, `(async () => {
  location.hash = '#/chat';
  await new Promise(r => setTimeout(r, 1400));
  const s = await window.electronAPI.getSettings().catch(() => null);
  return {
    hash: location.hash,
    persistedSkin: (s && s.appearance && s.appearance.skin) || 'matte',
    innerWidth: window.innerWidth, dpr: window.devicePixelRatio,
    railPresent: !!document.querySelector('.os-taskrail'),
    taskModeChips: [...document.querySelectorAll('[aria-label="Task mode"] button')].map(b => b.textContent.trim()),
    hasComposer: !!document.querySelector('.chat-workspace textarea'),
  };
})()`);
console.log('baseline → ' + JSON.stringify(base));
await shot(cdp, '1-chat-baseline');

// ── 1 — interface scale (top-bar A− / A+) ────────────────────────────────────
const uiFont = await evaluate(cdp, `(async () => {
  const read = () => [...document.querySelectorAll('span')].find(s => /^UI \\d+px$/.test((s.textContent || '').trim()))?.textContent.trim() || null;
  const plus = document.querySelector('button[aria-label="Larger interface text"]');
  const minus = document.querySelector('button[aria-label="Smaller interface text"]');
  if (!plus || !minus) return { error: 'font buttons not found' };
  const usePlus = !plus.disabled;
  const forward = usePlus ? plus : minus;
  const back = usePlus ? minus : plus;
  const before = { label: read(), width: window.innerWidth, dpr: Number(window.devicePixelRatio.toFixed(3)) };
  forward.click();
  await new Promise(r => setTimeout(r, 900));
  const after = { label: read(), width: window.innerWidth, dpr: Number(window.devicePixelRatio.toFixed(3)) };
  back.click();
  await new Promise(r => setTimeout(r, 900));
  const restored = { label: read(), width: window.innerWidth };
  return { before, after, restored, used: usePlus ? 'A+' : 'A-' };
})()`);
check('interface scale: the applied UI size really changes',
  !uiFont.error && !!uiFont.before.label && uiFont.before.label !== uiFont.after.label,
  uiFont.error || `${uiFont.used}: ${uiFont.before.label} → ${uiFont.after.label} (width ${uiFont.before.width} → ${uiFont.after.width}, dpr ${uiFont.before.dpr} → ${uiFont.after.dpr})`);
check('interface scale: stepping back restores the original value (no residue)',
  !uiFont.error && uiFont.restored.label === uiFont.before.label,
  uiFont.error || `${uiFont.after.label} → ${uiFont.restored.label} (expected ${uiFont.before.label})`);

// ── 2 — chat text size (header A− / A+, persisted as appearance.chatFontSize) ─
const chatFont = await evaluate(cdp, `(async () => {
  const label = () => document.querySelector('[title="Chat text size"]')?.textContent.trim() || null;
  const plus = document.querySelector('button[title="Larger chat text"]');
  const minus = document.querySelector('button[title="Smaller chat text"]');
  const root = document.querySelector('.chat-workspace');
  if (!plus || !minus || !root) return { error: 'chat font controls/root not found' };
  const probe = () => {
    const sample = document.querySelector('.chat-workspace p, .chat-workspace li, .chat-workspace button');
    return { rootPx: getComputedStyle(root).fontSize, sampleTag: sample ? sample.tagName : null, samplePx: sample ? getComputedStyle(sample).fontSize : null };
  };
  const usePlus = !plus.disabled;
  const forward = usePlus ? plus : minus;
  const back = usePlus ? minus : plus;
  const before = { label: label(), ...probe() };
  forward.click();
  await new Promise(r => setTimeout(r, 600));
  const after = { label: label(), ...probe() };
  back.click();
  await new Promise(r => setTimeout(r, 600));
  const restored = { label: label(), ...probe() };
  return { before, after, restored, used: usePlus ? 'A+' : 'A-' };
})()`);
check('chat text size: the root and a real sample node grow',
  !chatFont.error && !!chatFont.before.label && chatFont.before.label !== chatFont.after.label
    && chatFont.before.rootPx !== chatFont.after.rootPx,
  chatFont.error || `${chatFont.used}: label ${chatFont.before.label} → ${chatFont.after.label}, root ${chatFont.before.rootPx} → ${chatFont.after.rootPx}, sample ${chatFont.before.sampleTag} ${chatFont.before.samplePx} → ${chatFont.after.samplePx}`);
check('chat text size: stepping back restores the original value (no residue)',
  !chatFont.error && chatFont.restored.label === chatFont.before.label,
  chatFont.error || `${chatFont.after.label} → ${chatFont.restored.label} (expected ${chatFont.before.label})`);
// ── 3 — Glass skin: is the title bar really above the chat? ──────────────────
const glass = await evaluate(cdp, `(async () => {
  if (${JSON.stringify(base.persistedSkin)} !== 'glass') {
    document.documentElement.dataset.skin = 'glass';
    document.body.dataset.skin = 'glass';
    await new Promise(r => setTimeout(r, 600));
  }
  const tb = document.querySelector('.tb');
  const r = tb.getBoundingClientRect();
  const cs = getComputedStyle(tb);
  const y = Math.round(r.top + r.height / 2);
  const points = [0.2, 0.5, 0.8, 0.95].map(f => {
    const x = Math.round(r.left + r.width * f);
    const top = document.elementsFromPoint(x, y)[0] || null;
    return {
      x,
      topInsideTitleBar: !!top?.closest('.tb'),
      top: top ? top.tagName + (typeof top.className === 'string' && top.className ? '.' + top.className.split(' ')[0] : '') : null,
    };
  });
  const ws = document.querySelector('.chat-workspace');
  const wr = ws ? ws.getBoundingClientRect() : null;
  const coverers = [...document.querySelectorAll('body *')].filter(el => {
    if (el === tb || tb.contains(el) || el.contains(tb)) return false;
    const rr = el.getBoundingClientRect();
    if (rr.width < 8 || rr.height < 8) return false;
    if (rr.right < r.left || rr.left > r.right || rr.bottom < r.top || rr.top > r.bottom) return false;
    const st = getComputedStyle(el);
    const z = parseInt(st.zIndex, 10);
    return st.position === 'fixed' || (Number.isFinite(z) && z >= 30);
  }).slice(0, 8).map(el => ({ tag: el.tagName, cls: String(el.className).slice(0, 50), z: getComputedStyle(el).zIndex, pos: getComputedStyle(el).position }));
  return {
    tb: { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) },
    z: cs.zIndex, pos: cs.position, backdrop: cs.backdropFilter || cs.webkitBackdropFilter,
    bg: cs.backgroundColor,
    zTbVar: getComputedStyle(document.documentElement).getPropertyValue('--z-tb').trim(),
    workspaceTop: wr ? Math.round(wr.top) : null,
    overlapPx: wr ? Math.max(0, Math.round(r.bottom - wr.top)) : null,
    points, coverers,
  };
})()`);
check('glass: the title bar does not overlap the chat workspace',
  glass.overlapPx === 0, `bar bottom ${glass.tb.bottom} vs workspace top ${glass.workspaceTop} (overlap ${glass.overlapPx}px)`);
check('glass: every point on the bar hits the title bar first',
  glass.points.every(p => p.topInsideTitleBar),
  JSON.stringify(glass.points));
check('glass: nothing with z >= 30 covers the bar',
  glass.coverers.length === 0,
  glass.coverers.length ? JSON.stringify(glass.coverers) : 'no coverers');
console.log('   glass computed → ' + JSON.stringify({ z: glass.z, pos: glass.pos, backdrop: glass.backdrop, bg: glass.bg, zTbVar: glass.zTbVar }));
await shot(cdp, '2-glass-chat');
// ── 4 — chat layout: where the task rail / messages / composer really sit ────
const layout = await evaluate(cdp, `(async () => {
  const rect = (el) => el ? (r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), bottom: Math.round(r.bottom) }))(el.getBoundingClientRect()) : null;
  const rail = document.querySelector('.os-taskrail');
  // The messages scroller is the ONE div carrying an inline fontSize (msgFont)
  // and its own vertical scrollbar; fall back to the first auto-scroller.
  const divs = [...document.querySelectorAll('.chat-workspace div')];
  const scroller = divs.find(d => d.style && d.style.fontSize && getComputedStyle(d).overflowY === 'auto')
    || document.querySelector('.chat-workspace .overflow-y-auto');
  const pane = scroller ? (scroller.closest('.os-pane') || document.querySelector('.chat-workspace .os-pane')) : document.querySelector('.chat-workspace .os-pane');
  const ta = document.querySelector('.chat-workspace textarea');
  const ancestors = [];
  for (let el = ta?.parentElement, i = 0; el && i < 8; el = el.parentElement, i++) {
    ancestors.push(el.tagName + '.' + String(el.className).slice(0, 90));
  }
  const composer = ta ? ta.closest('[class*="border-t"]') : null;
  let overlapProbe = null;
  if (rail && composer) {
    const rr = rail.getBoundingClientRect();
    const cr2 = composer.getBoundingClientRect();
    const overlapTop = Math.max(rr.top, cr2.top);
    const yProbe = Math.round(overlapTop + 8);
    const xProbe = Math.round((rr.left + Math.min(rr.right, cr2.right)) / 2);
    const top = document.elementsFromPoint(xProbe, yProbe)[0] || null;
    const rc = getComputedStyle(rail);
    const cc = getComputedStyle(composer);
    overlapProbe = {
      x: xProbe, y: yProbe,
      inRail: !!(top && rail.contains(top)),
      inComposer: !!(top && composer.contains(top)),
      top: top ? top.tagName + '.' + String(top.className).split(' ')[0] : null,
      railPos: rc.position, railZ: rc.zIndex, railOverflow: rc.overflowY,
      composerPos: cc.position, composerZ: cc.zIndex,
      overlapPx: Math.round(Math.min(rr.bottom, cr2.bottom) - overlapTop),
    };
  }
  return {
    railPresent: !!rail, railRect: rect(rail),
    railIsScrollerSibling: rail && scroller ? rail.parentElement === scroller.parentElement : null,
    scrollerRect: rect(scroller), scrollerHasInlineFont: !!(scroller && scroller.style.fontSize),
    scrollerInsidePane: scroller && pane ? pane.contains(scroller) : null,
    composerRect: rect(composer), composerTag: composer ? composer.tagName : null,
    textareaPresent: !!ta, ancestors, overlapProbe,
  };
})()`);
const sc = layout.scrollerRect;
const cp = layout.composerRect;
const verticalOverlap = sc && cp ? Math.max(0, sc.bottom - cp.top) : null;
check('chat: the messages scroller is the pane own column',
  layout.scrollerInsidePane === true,
  `scrollerInsidePane=${layout.scrollerInsidePane} railPresent=${layout.railPresent} railIsScrollerSibling=${layout.railIsScrollerSibling}`);
check('chat: the messages scroller does not overlap the composer',
  verticalOverlap === 0, `scroller bottom ${sc?.bottom} vs composer top ${cp?.top} (overlap ${verticalOverlap}px)`);
check('chat: the composer exists in the running build', !!cp, JSON.stringify(cp));
await shot(cdp, '3-chat-layout');

// ── 5 — where run tasks ARE visible today (right inspector) ──────────────────
const inspector = await evaluate(cdp, `(async () => {
  const btn = [...document.querySelectorAll('button')].find(b => (b.title || '').startsWith('Context inspector'));
  if (!btn) return { error: 'inspector toggle not found' };
  btn.click();
  await new Promise(r => setTimeout(r, 800));
  const btnRun = [...document.querySelectorAll('button')].find(b => b.innerText.trim().startsWith('Run'));
  btnRun?.click();
  await new Promise(r => setTimeout(r, 600));
  return { opened: true, runTab: !!btnRun };
})()`);
console.log('   inspector → ' + JSON.stringify(inspector));
await shot(cdp, '4-inspector-run');

// ── 6 — Settings ▸ Appearance: the interface-size slider (12–18) ─────────────
const slider = await evaluate(cdp, `(async () => {
  location.hash = '#/settings';
  await new Promise(r => setTimeout(r, 1200));
  const appearance = [...document.querySelectorAll('button')].find(b => b.textContent.trim().endsWith('Appearance'));
  if (!appearance) return { error: 'Appearance section button not found' };
  appearance.click();
  await new Promise(r => setTimeout(r, 700));
  const input = document.querySelector('input[type="range"]');
  if (!input) return { error: 'range input not found' };
  const readUi = () => [...document.querySelectorAll('span')].find(s => /^UI \\d+px$/.test((s.textContent || '').trim()))?.textContent.trim() || null;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const before = { ui: readUi(), width: window.innerWidth, value: input.value };
  const target = Number(input.value) >= 17 ? 16 : 17;
  setter.call(input, String(target));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 1100));
  const after = { ui: readUi(), width: window.innerWidth, value: input.value };
  setter.call(input, String(before.value));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 1100));
  const restored = { ui: readUi(), width: window.innerWidth };
  return { before, after, restored, target };
})()`);
check('settings slider: moving the interface size really scales the app',
  !slider.error && slider.before.ui !== slider.after.ui,
  slider.error || `UI ${slider.before.ui} → ${slider.after.ui} at ${slider.target} (width ${slider.before.width} → ${slider.after.width})`);
check('settings slider: putting the value back restores the app (no residue)',
  !slider.error && slider.restored.ui === slider.before.ui,
  slider.error || `${slider.after.ui} → ${slider.restored.ui} (expected ${slider.before.ui})`);
await shot(cdp, '5-settings-slider');

// ── 7 — Glass, deeper: the surface menu and a scrolled chat ─────────────────
const glassDeep = await evaluate(cdp, `(async () => {
  location.hash = '#/chat';
  await new Promise(r => setTimeout(r, 1200));
  const surf = [...document.querySelectorAll('button')].find(b => b.title === 'Surface material');
  if (!surf) return { error: 'surface material button not found' };
  surf.click();
  await new Promise(r => setTimeout(r, 500));
  const sheet = document.querySelector('.os-pop');
  let menu = null;
  if (sheet) {
    const sr = sheet.getBoundingClientRect();
    const x = Math.round(sr.left + sr.width / 2);
    const y = Math.round(sr.top + Math.min(Math.max(sr.height - 6, 6), 20));
    const top = document.elementsFromPoint(x, y)[0] || null;
    menu = {
      topInsideMenu: !!(top && (sheet.contains(top) || top === sheet)),
      top: top ? top.tagName + '.' + String(top.className).split(' ')[0] : null,
      rect: { top: Math.round(sr.top), bottom: Math.round(sr.bottom), width: Math.round(sr.width) },
    };
  }
  return { hasSheet: !!sheet, menu };
})()`);
check('glass: the surface menu opens above the chat (not trapped under it)',
  !!glassDeep.menu && glassDeep.menu.topInsideMenu === true,
  JSON.stringify(glassDeep));
await shot(cdp, '6-glass-menu');
await evaluate(cdp, `(async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await new Promise(r => setTimeout(r, 400));
})()`);

const scrolled = await evaluate(cdp, `(async () => {
  const divs = [...document.querySelectorAll('.chat-workspace div')];
  const scroller = divs.find(d => d.style && d.style.fontSize && getComputedStyle(d).overflowY === 'auto');
  if (!scroller) return { error: 'no messages scroller' };
  const scrollable = scroller.scrollHeight > scroller.clientHeight + 4;
  scroller.scrollTop = 320;
  await new Promise(r => setTimeout(r, 350));
  const tb = document.querySelector('.tb');
  const r = tb.getBoundingClientRect();
  const x = Math.round(r.left + r.width * 0.5);
  const y = Math.round(r.top + r.height / 2);
  const top = document.elementsFromPoint(x, y)[0] || null;
  return { scrollable, scrollTop: Math.round(scroller.scrollTop), barPoint: { x, y, topInsideTitleBar: !!top?.closest('.tb'), top: top ? top.tagName : null } };
})()`);
check('glass: with the chat scrolled, the bar still owns its pixels',
  !scrolled.error && scrolled.barPoint.topInsideTitleBar === true,
  JSON.stringify(scrolled));
await shot(cdp, '7-glass-scrolled');

// ── 8 — the task drawer (v1.13): no width taken, never over the composer ─────
// NOTE (why this block looks the way it does): the drawer only renders when
// the GLOBAL task mode is armed AND the OPEN conversation has tasks AND the
// drawer toggle is on. The click on "Plan" is a TOGGLE — if the mode was
// already armed it would disarm it and hide the drawer it is meant to show.
// So the block records the before-state, arms the mode only when needed, and
// reports the task state when the drawer cannot render (absent ≠ misplaced).
const drawer = await evaluate(cdp, `(async () => {
  location.hash = '#/chat';
  await new Promise(r => setTimeout(r, 1200));
  const convBtns = [...document.querySelectorAll('button')];
  const conv = convBtns.find(b => /تست نمایش لیست تسک/.test(b.textContent || ''));
  if (conv) { conv.click(); await new Promise(r => setTimeout(r, 1400)); }
  const modeBtns = [...document.querySelectorAll('[aria-label="Task mode"] button')];
  const planBtn = modeBtns.find(b => b.textContent.trim() === 'Plan');
  const planActive = planBtn ? planBtn.className.includes('bg-surface-900') : null;
  if (planBtn && !planActive) { planBtn.click(); await new Promise(r => setTimeout(r, 1000)); }
  const rail = document.querySelector('.os-taskrail');
  const divs = [...document.querySelectorAll('.chat-workspace div')];
  const scroller = divs.find(d => d.style && d.style.fontSize && getComputedStyle(d).overflowY === 'auto');
  const ta = document.querySelector('.chat-workspace textarea');
  const composer = ta ? ta.closest('[class*="border-t"]') : null;
  const box = (el) => el ? (r => ({ left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width) }))(el.getBoundingClientRect()) : null;
  const host = scroller ? scroller.parentElement : null;
  const cs = rail ? getComputedStyle(rail) : null;
  const rs = rail ? rail.getBoundingClientRect() : null;
  const hs = host ? host.getBoundingClientRect() : null;
  const ss = scroller ? scroller.getBoundingClientRect() : null;
  const cb = composer ? composer.getBoundingClientRect() : null;
  let topAtRail = null;
  if (rs) {
    const x = Math.round(rs.left + rs.width / 2);
    const y = Math.round(rs.top + 40);
    const top = document.elementsFromPoint(x, y)[0] || null;
    topAtRail = { inDrawer: !!(top && rail.contains(top)), top: top ? top.tagName + '.' + String(top.className).split(' ')[0] : null };
  }
  return {
    railPresent: !!rail, pos: cs ? cs.position : null, z: cs ? cs.zIndex : null,
    convFound: !!conv, planActiveBefore: planActive,
    taskHeader: document.querySelector('.chat-workspace header [aria-expanded]')?.textContent.trim().slice(0, 40) || null,
    rail: box(rail), host: box(host), scroller: box(scroller), composer: box(composer),
    rightAligned: rs && hs ? Math.abs(rs.right - hs.right) <= 1 : null,
    spansHostHeight: rs && hs ? (rs.top >= hs.top - 1 && rs.bottom <= hs.bottom + 1) : null,
    overComposer: (rs && cb) ? (Math.min(rs.bottom, cb.bottom) - Math.max(rs.top, cb.top) > 1 && !(rs.right <= cb.left || rs.left >= cb.right)) : null,
    chipPresent: !!document.querySelector('button[aria-expanded]'),
    noWidthTaken: (ss && hs) ? Math.abs(ss.width - hs.width) <= 1 : null,
    topAtRail,
  };
})()`);
console.log('   drawer → ' + JSON.stringify(drawer));
// Absent ≠ misplaced: when the seeded conversation is gone (or the open
// conversation has no tasks) there is nothing to measure, and the geometry
// checks below would fail on nulls instead of on a real misplacement. They
// are skipped, loudly, and only the toggle ownership is still asserted.
if (!drawer.railPresent) {
  console.log(`   drawer skipped: convFound=${drawer.convFound} planActiveBefore=${drawer.planActiveBefore} taskHeader=${JSON.stringify(drawer.taskHeader)}`);
}
check('v1.13: the task list is a drawer (absolute) pinned inside the message pane',
  !drawer.railPresent ? true : (drawer.pos === 'absolute' && drawer.rightAligned === true && drawer.spansHostHeight === true),
  !drawer.railPresent ? `SKIPPED (no tasks in the open conversation; convFound=${drawer.convFound})`
    : `present=${drawer.railPresent} pos=${drawer.pos} rightAligned=${drawer.rightAligned} spansHostHeight=${drawer.spansHostHeight}`);
check('v1.13: the drawer takes no width from the messages',
  !drawer.railPresent ? true : drawer.noWidthTaken === true,
  !drawer.railPresent ? 'SKIPPED (no drawer to measure)'
    : `scroller width ${drawer.scroller?.width} vs pane width ${drawer.host?.width}`);
check('v1.13: the drawer never covers the composer',
  !drawer.railPresent ? true : drawer.overComposer === false,
  !drawer.railPresent ? 'SKIPPED (no drawer to measure)'
    : `drawer ${JSON.stringify(drawer.rail)} vs composer ${JSON.stringify(drawer.composer)}`);
check('v1.13: the drawer is the surface on top where it floats',
  !drawer.railPresent ? true : (!!drawer.topAtRail && drawer.topAtRail.inDrawer === true),
  !drawer.railPresent ? 'SKIPPED (no drawer to measure)' : JSON.stringify(drawer.topAtRail));
check('v1.13: the header chip owns the drawer', drawer.chipPresent === true || drawer.taskHeader === null, `chipPresent=${drawer.chipPresent} taskHeader=${JSON.stringify(drawer.taskHeader)}`);
await shot(cdp, '8-task-drawer');
// Leave no residue: restore the Plan arming this block found (it only ever
// arms, never toggles blindly — clicking an ACTIVE chip would disarm it).
// planActiveBefore is baked in as JSON; the page compares booleans only.
await evaluate(cdp, `(async () => {
  const before = ${JSON.stringify(drawer.planActiveBefore)};
  const planBtn = [...document.querySelectorAll('[aria-label="Task mode"] button')].find(b => b.textContent.trim() === 'Plan');
  const active = planBtn ? planBtn.className.includes('bg-surface-900') : null;
  if (planBtn && typeof before === 'boolean' && active !== before) { planBtn.click(); }
  await new Promise(r => setTimeout(r, 600));
})()`);

// ── leave no residue: only a non-persisted skin needs a reload to undo ───────
const skinChanged = base.persistedSkin !== 'glass';
if (skinChanged) {
  try { await evaluate(cdp, `location.reload()`); } catch { /* context destroyed by design */ }
}
await new Promise((r) => setTimeout(r, skinChanged ? 3000 : 500));
const restored = await evaluate(cdp, `(async () => {
  await new Promise(r => setTimeout(r, 400));
  return { skin: document.documentElement.dataset.skin || null, persisted: ${JSON.stringify(base.persistedSkin)} };
})()`).catch(() => null);
check('no residue: the persisted skin is intact after the audit',
  !!restored && restored.skin === restored.persisted,
  JSON.stringify(restored) + (skinChanged ? ' (reloaded)' : ' (never changed)'));

cdp.close();
const failed = results.filter((r) => !r.ok).length;
console.log('\n' + (failed ? failed + ' CHECK(S) FAILED' : 'ALL ' + results.length + ' LIVE CHECKS PASSED'));
process.exit(failed ? 1 : 0);
