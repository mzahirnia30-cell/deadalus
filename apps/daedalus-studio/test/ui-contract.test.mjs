// ui-contract.test.mjs — the interface's promises, asserted once each.
//
// These read the shipped sources (CSS/TSX/main/preload), because the failures
// they encode were contract violations, not logic bugs: a design system consumed
// by zero components, `data-density` written with no CSS reading it, an OS window
// frame instead of ours, gimmick animation loops, hover jitter, capped API
// settings, and an agent persona pasted into three files. Tables keep each
// promise in one line; nothing is asserted twice.
//
// Behaviour with real inputs lives in the other suites (chat-kilo, sandbox,
// cognition, db-smoke, toolProtocol, providerModels, designSummary).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// postcss ships with vite and is used here as a REAL CSS parser: a lint that only
// counts braces cannot see a rule swallowed by an unterminated one.
const require = createRequire(import.meta.url);
const postcss = require('postcss');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const SRC = {
  mainIndex: 'src/main/index.ts',
  mainMcp: 'src/main/mcp.ts',
  mainAi: 'src/main/ai.ts',
  preload: 'src/preload/index.ts',
  types: 'src/renderer/types/electron.d.ts',
  titleBar: 'src/renderer/components/layout/TitleBar.tsx',
  layout: 'src/renderer/components/layout/MainLayout.tsx',
  sidebar: 'src/renderer/components/layout/Sidebar.tsx',
  statusBar: 'src/renderer/components/layout/StatusBar.tsx',
  palette: 'src/renderer/components/command/CommandPalette.tsx',
  commands: 'src/renderer/services/commands.ts',
  glyphs: 'src/renderer/components/shared/osGlyphs.tsx',
  identity: 'src/renderer/services/agentIdentity.ts',
  loop: 'src/renderer/services/agentLoop.ts',
  aiService: 'src/renderer/services/aiService.ts',
  dashboard: 'src/renderer/routes/Dashboard.tsx',
  chat: 'src/renderer/routes/Chat.tsx',
  settings: 'src/renderer/routes/Settings.tsx',
  themePicker: 'src/renderer/components/chat/ThemePicker.tsx',
  themes: 'src/renderer/services/themes.ts',
  themeProvider: 'src/renderer/theme/ThemeProvider.tsx',
  main: 'src/renderer/main.tsx',
  shell: 'src/renderer/styles/shell.css',
  globals: 'src/renderer/styles/globals.css',
  animations: 'src/renderer/styles/animations.css',
  permissions: 'src/renderer/services/permissions.ts',
  store: 'src/renderer/stores/chatStore.ts',
  uiScale: 'src/renderer/services/uiScale.ts',
  tasks: 'src/renderer/routes/Tasks.tsx',
  toast: 'src/renderer/components/shared/Toast.tsx',
  drawer: 'src/renderer/components/chat/PermissionDrawer.tsx',
  dialog: 'src/renderer/components/shared/Dialog.tsx',
  taskRunner: 'src/renderer/services/taskRunner.ts',
  audit: 'test/cdp-ui-audit.mjs',
  presets: 'src/renderer/services/providerPresets.ts',
  mainModels: 'src/main/providerModels.ts',
  tailwind: 'tailwind.config.js',
};
const text = Object.fromEntries(Object.entries(SRC).map(([k, p]) => [k, read(p)]));

/** Every [label, predicate] pair must hold. */
function expectAll(pairs) {
  for (const [label, ok] of pairs) assert.ok(ok, label);
}
/** Substring tables: [file, needed, ...] and [file, banned, ...]. */
function needs(rows) {
  expectAll(rows.map(([file, s]) => [`${SRC[file]} must contain ${JSON.stringify(s)}`, text[file].includes(s)]));
}
function bans(rows) {
  expectAll(rows.map(([file, s]) => [`${SRC[file]} must not contain ${JSON.stringify(s)}`, !text[file].includes(s)]));
}

// ---------------------------------------------------------------------------

test('the window is ours end to end: frameless → main → preload → types → title bar', () => {
  needs([
    ['mainIndex', 'frame: false'],
    ['mainIndex', "ipcMain.handle('window:control'"],
    ['mainIndex', "ipcMain.handle('window:state'"],
    ['mainIndex', 'mainWindow.minimize()'],
    ['mainIndex', 'mainWindow.maximize()'],
    ['preload', "windowControl: (action: 'minimize' | 'toggle-maximize' | 'toggle-fullscreen' | 'close')"],
    ['preload', "inv('window:control', action)"],
    ['preload', 'onWindowState:'],
    ['types', "windowControl: (action: 'minimize' | 'toggle-maximize' | 'toggle-fullscreen' | 'close')"],
    ['types', 'onWindowState:'],
    ['titleBar', "control('minimize')"],
    ['titleBar', "control('toggle-maximize')"],
    ['titleBar', "control('close')"],
    ['titleBar', 'onWindowState'],
    ['titleBar', 'DAEDALUS STUDIO'],
    ['titleBar', 'data-role="close"'],
    ['shell', ".tb-win button[data-role='close']:hover"],
  ]);
});

test('the shell owns the viewport; inner panes scroll, with the scrollbar hidden', () => {
  needs([
    // The shell is viewport-sized through the preview-compensated units, because a
    // root `zoom` (the browser fallback for the interface scale) does not
    // re-resolve 100vh — measured as 62 px of overflow at 1.07× and 326 px at 1.29×.
    ['layout', 'calc(100vw / var(--preview-zoom, 1))'],
    ['layout', 'calc(100vh / var(--preview-zoom, 1))'],
    ['layout', 'min-h-0'],
    ['layout', 'os-scroll'],
    ['layout', '<TitleBar />'],
    ['layout', '<CommandPalette />'],
    ['main', "import './styles/shell.css'"],
  ]);
  expectAll([
    ['inner panes scroll', /os-scroll[^"]*overflow-y-auto/.test(text.layout)],
    ['scrollbar hidden (Firefox)', /\.os-scroll \{[^}]*scrollbar-width: none/.test(text.globals)],
    ['scrollbar hidden (Chromium)', /\.os-scroll::-webkit-scrollbar \{[^}]*width: 0/.test(text.globals)],
  ]);
});

test('the design system is consumed, not merely defined', () => {
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, out);
      else if (e.name.endsWith('.tsx')) out.push(fs.readFileSync(full, 'utf8'));
    }
    return out;
  };
  const components = walk(path.join(root, 'src/renderer'));
  // class → components that render it (a shared surface has several owners, a
  // rail class legitimately has one). These are the MEASURED counts: an earlier
  // version of this check used a loose pattern that counted classes mentioned in
  // prose, which is how `.quick` looked shared when a single component used it.
  const consumption = { card: 3, 'rail-item': 1, tile: 1, page: 4, pill: 2, quick: 1, dot: 2 };
  for (const [cls, atLeast] of Object.entries(consumption)) {
    assert.ok(text.shell.includes('.' + cls), `shell.css does not define .${cls}`);
    const users = components.filter((src) => new RegExp(`className="[^"]*\\b${cls}\\b`).test(src)).length;
    assert.ok(users >= atLeast, `.${cls} is defined but rendered by ${users} component(s) (expected ≥ ${atLeast})`);
  }
  // One name per surface: the v1.5 dead classes must not come back.
  for (const dead of ['.os-nav-item {', '.os-rail {', '.os-card {', '.dotmatrix {']) assert.ok(!text.globals.includes(dead), 'dead class back in globals.css: ' + dead);
  assert.ok(!text.sidebar.includes('os-nav-item'), 'the rail went back to the dead class name');
});

test('every CSS rule is parsed — no block may swallow the next one', () => {
  // The bug this locks: `.tb-seg button {` was left unterminated, so the parser
  // made `.tb-clock` a CHILD of it. The clock's styles silently never applied, and
  // an unstyled <time> in a 40 px strip is exactly the overlap the user reported.
  for (const [name, css] of [['shell', text.shell], ['globals', text.globals], ['animations', text.animations]]) {
    const root = postcss.parse(css, { from: name + '.css' });
    const nested = [];
    root.walkRules((r) => { if (r.nodes && r.nodes.some((n) => n.type === 'rule')) nested.push(r.selector); });
    assert.deepEqual(nested, [], `${name}.css has a rule nested inside another rule: ${nested.join(', ')}`);
  }
  // The chrome rules the title bar relies on must exist as real top-level rules.
  const root = postcss.parse(text.shell, { from: 'shell.css' });
  const top = root.nodes.filter((n) => n.type === 'rule').map((n) => n.selector);
  for (const sel of ['.tb', '.tb-seg button', '.tb-clock', '.tb-clock span', '.tb-clock small', '.tb-font', '.tb-win button']) {
    assert.ok(top.includes(sel), `shell.css is missing the rule ${sel}`);
  }
  // The clock reserves its own space instead of overprinting the controls.
  const clock = root.nodes.find((n) => n.type === 'rule' && n.selector === '.tb-clock');
  const body = Object.fromEntries((clock.nodes || []).map((d) => [d.prop, d.value]));
  assert.equal(body['flex'], 'none', '.tb-clock must not shrink into the controls');
  assert.match(String(body['white-space']), /nowrap/, '.tb-clock must not wrap into two lines');
  assert.ok(body['min-width'], '.tb-clock must reserve width');
});

test('density is a setting CSS actually reads', () => {
  needs([['themeProvider', "setAttribute('data-density'"], ['titleBar', 'updateAppearance({ density:']]);
  needs([
    ['shell', "[data-density='compact']"],
    ['shell', "[data-density='narrow']"],
    ['shell', "[data-density='narrow'] .tiles"],
  ]);
});

test('motion stays functional: one live loop per layer, and no dead keyframes', () => {
  // Exactly one deliberate loop in each motion layer, and it must be the live
  // "thinking" signal — not decoration.
  for (const [file, expected] of [['shell', 'dot-spin'], ['animations', 'thinking-sweep']]) {
    const loops = text[file].match(/animation:[^;]*infinite/g) || [];
    assert.equal(loops.length, 1, `${SRC[file]} must have exactly one deliberate loop, found: ${loops.join(' | ')}`);
    assert.ok(loops[0].includes(expected), `the loop in ${SRC[file]} must be ${expected}, found: ${loops[0]}`);
  }
  // Generic guard against the whole class of regression (crane slew, logo ring,
  // aurora pan, power breathe …): a keyframe nobody animates is dead weight, and
  // so is a motion class no component renders.
  const sources = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) sources(full, out);
      else if (/\.(tsx?|css)$/.test(e.name)) out.push(fs.readFileSync(full, 'utf8'));
    }
    return out;
  };
  const all = sources(path.join(root, 'src')).join('\n');
  const animated = new Set((all.match(/animation(?:-name)?:[^;{}]*?([A-Za-z_][A-Za-z0-9_-]*)\s*(?:\d|\.|ease|linear|both|infinite)/g) || []).map((d) => d.replace(/^animation(-name)?:\s*/, '').split(/[\s;]/)[0]));
  for (const [file, css] of [['shell', text.shell], ['animations', text.animations]]) {
    for (const name of css.match(/@keyframes\s+([A-Za-z0-9_-]+)/g) || []) {
      const keyframe = name.replace('@keyframes ', '');
      assert.ok(animated.has(keyframe), `${SRC[file]} defines @keyframes ${keyframe}, which nothing animates`);
    }
  }
  needs([['animations', 'prefers-reduced-motion']]);
});

test('no interactive surface lifts, scales or transitions everything', () => {
  const surfaces = ['themePicker', 'chat', 'settings'];
  for (const file of surfaces) {
    for (const banned of ['hover:-translate-y', 'hover:scale-', 'transition-all']) {
      assert.ok(!text[file].includes(banned), `${SRC[file]} still uses ${banned} (hover jitter)`);
    }
  }
});

test('the command palette is reachable and every entry performs a real action', () => {
  needs([
    ['commands', 'export function openPalette'],
    ['commands', 'export function useGlobalPaletteKey'],
    ['commands', "e.key.toLowerCase() === 'k'"],
    ['layout', 'useGlobalPaletteKey()'],
    ['titleBar', 'openPalette()'],
    ['palette', 'registerPalette('],
    ['palette', 'navigate(r.path)'],
    ['palette', 'savePermission(p.key as PermissionKey'],
    ['palette', 'devtoolsToggle'],
    ['palette', 'Nothing matches'],
  ]);
  const routes = [...text.palette.matchAll(/\{ path: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(new Set(routes).size, routes.length, 'duplicate route rows in the palette');
  assert.equal(routes.length, 12, 'the palette must cover all twelve routes, found ' + routes.length);
  for (const r of ['/', '/chat', '/settings', '/agent-teams', '/workspace3d']) assert.ok(routes.includes(r), 'palette missing route ' + r);
});

test('the rail carries every section, the dot-matrix marker, and honest access state', () => {
  needs([
    ['shell', ".rail-item[data-active='true']::before"],
    ['shell', 'box-shadow: 0 -5px 0 -1px'],
    ['sidebar', 'rail-item'],
    ['sidebar', 'loadPermissions()'],
    ['sidebar', "onCount !== null ? `${onCount}/${total}` : '—'"],
  ]);
  const paths = [...text.sidebar.matchAll(/path: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(paths.length >= 11, 'the rail lost sections: ' + paths.length);
  for (const p of ['/', '/chat', '/agents', '/knowledge', '/settings']) assert.ok(paths.includes(p), 'rail missing ' + p);
});

test('the interface is DAEDALUS-drawn: our pens, our surfaces, no vendor naming', () => {
  needs([
    ['glyphs', 'Technical pen'],
    ['glyphs', 'Round pen'],
    ['glyphs', 'marker'],
    ['glyphs', 'normalizeIconSet'],
    ['themes', 'export function applySkin'],
    ['themes', 'normalizeSkin'],
    ['themes', "setProperty('--os-accent'"],
    ['shell', 'var(--os-accent'],
    ['globals', 'body[data-skin="matte"]::before'],
  ]);
  expectAll([
    ['glass skin is a material', /\[data-skin='glass'\][\s\S]*backdrop-filter/.test(text.shell)],
    ['graphite skin removes the blur', /\[data-skin='graphite'\][\s\S]*backdrop-filter: none/.test(text.shell)],
  ]);
  // Three surfaces; three pens. Legacy ids still resolve so a saved setting never breaks the rail.
  for (const id of ['matte', 'glass', 'graphite']) {
    assert.ok(text.themes.includes("id: '" + id + "'"), 'skin missing: ' + id);
    assert.ok(text.globals.includes('[data-skin="' + id + '"]'), 'no CSS behaviour for skin ' + id);
  }
  for (const id of ['draft', 'round', 'solid']) {
    assert.ok(text.glyphs.includes("id: '" + id + "'"), 'icon set missing: ' + id);
    assert.ok(text.glyphs.includes(id + ': {'), 'icon style missing: ' + id);
  }
  assert.ok(text.glyphs.includes("nothing: 'draft'"), 'legacy icon id must still resolve');
  for (const file of ['glyphs', 'themes', 'themePicker', 'sidebar', 'titleBar', 'palette', 'shell']) {
    // Case-sensitive on purpose: the lowercase legacy ids ('mac', 'ios') are the
    // accepted backward-compatible mapping onto our three pens.
    assert.ok(!/\bmacOS\b|\biOS\b|\bCupertino\b|\bApple HIG\b/.test(text[file]), `borrowed vendor naming is back in ${SRC[file]}`);
    assert.ok(!/traffic light/i.test(text[file]), `borrowed window chrome is back in ${SRC[file]}`);
  }
  // Every glyph the rail asks for exists in the glyph table.
  const used = [...text.sidebar.matchAll(/glyph: '([a-z0-9]+)'/g)].map((m) => m[1]);
  assert.ok(used.length >= 10, 'the rail should use the glyph vocabulary, found ' + used.length);
  const table = text.glyphs.slice(text.glyphs.indexOf('const P:'), text.glyphs.indexOf('interface IconStyle'));
  for (const name of used) assert.ok(table.includes('\n  ' + name + ': ['), 'glyph missing from table: ' + name);
});

test('the agent speaks with one DAEDALUS identity, shared by every prompt', () => {
  needs([
    ['identity', 'DAEDALUS_IDENTITY'],
    ['identity', 'CHARTER'],
    ['loop', "import { identityBlock } from './agentIdentity'"],
    ['aiService', "import { identityBlock } from './agentIdentity'"],
    ['loop', 'identityBlock(),'],
  ]);
  const rules = text.identity.match(/^\s{4}n: \d+,$/gm) || [];
  assert.equal(rules.length, 7, 'the charter must have exactly seven rules');
  for (const part of ['context is a budget', 'tool is a contract', 'checkable by the user', 'irreversible', 'Failure is information', 'trace', 'restate the original ask']) {
    assert.ok(text.identity.includes(part), 'charter rule missing: ' + part);
  }
  bans([
    ['loop', 'You are DAEDALUS, an AI architect inside'],
    ['aiService', 'You are DAEDALUS, an expert AI architectural assistant'],
  ]);
});

test('the dashboard is a still frame of real data, never a staged animation', () => {
  needs([
    ['dashboard', "dbOp<TokenSummary>('token/summary')"],
    ['dashboard', "dbOp<DecisionRow[]>('decision/list'"],
    ['dashboard', 'preview_design'],
    ['dashboard', 'Regenerate'],
    ['dashboard', 'fill="currentColor"'],
    ['dashboard', "const dash = '—'"],
    ['dashboard', 'Decision trace'],
  ]);
  bans([
    ['dashboard', 'builtRooms'],
    ['dashboard', 'animationDelay'],
    ['dashboard', '20000'],
    ['dashboard', '#0071e3'],
    ['chat', '/6000'],
  ]);
  // The input cap is gone from the code path, not merely from a label: the
  // composer has no maxLength and the store does not slice the prompt. (The
  // "N chars · uncapped" hint row was itself removed — it said nothing useful.)
  assert.ok(!/maxLength/.test(text.chat), 'the composer must not cap input');
  assert.ok(!/slice\(0, ?6000\)/.test(text.store), 'the store must not truncate the prompt');
});

test('developer mode and the API surface are real, not capped or faked', () => {
  needs([
    ['mainIndex', "ipcMain.handle('devtools:toggle'"],
    ['mainIndex', "ipcMain.handle('logs:list'"],
    ['mainIndex', "openDevTools({ mode: 'detach' })"],
    ['preload', "devtoolsToggle: () => inv('devtools:toggle')"],
    ['settings', 'devtoolsToggle()'],
    ['settings', 'logsList()'],
    ['mainAi', 'const DEFAULT_TIMEOUT = 300000;'],
    ['mainAi', 'options.maxTokens ?? 65536'],
    ['statusBar', 'ledgerSummary()'],
    ['statusBar', 'getSystemInfo()'],
    ['statusBar', "'—'"],
  ]);
  bans([
    ['settings', 'only available when running from source'],
    ['mainAi', '?? 4096'],
    ['statusBar', 'credits'],
  ]);
});

test('provider wiring, tokens, gates and the tool catalog stay honest', () => {
  needs([
    ['tailwind', "500: 'var(--primary-500)'"],
    ['globals', '--primary-500: #0071e3'],
    ['permissions', 'mcpServers'],
    ['loop', "name: 'mcp_tool'"],
    ['loop', "name: 'agent_learn'"],
    ['loop', "name: 'list_learnings'"],
    ['loop', 'executableSteps'],
    ['aiService', 'BUILTIN_FREE_PROVIDER'],
    ['aiService', 'export function resolveProvider'],
  ]);
  expectAll([
    ['tailwind must not hardcode the primary ramp', !/500:\s*'#0071e3'/.test(text.tailwind)],
    ['Chat.tsx must avoid primary-N/opacity modifiers', !/primary-\d+\//.test(text.chat)],
  ]);
  const autopilot = text.permissions.split('\n').find((l) => l.includes("key: 'autopilot'"));
  assert.ok(autopilot && /default:\s*false/.test(autopilot), 'autopilot must default to false (it must not bypass the LLM)');
});

// Server resolution is a contract too. The installed app spawned a bundled copy of
// `revit-mcp` that ships code without node_modules, so it died with MODULE_NOT_FOUND
// ("MCP server revit-mcp exited with code 1") and Revit was unreachable. A repo copy
// with its dependencies must win, and no server may be pointed at unexecutable
// TypeScript.
test('MCP servers resolve to something that can actually run', () => {
  const mcp = read('src/main/mcp.ts');
  // Resolution itself now lives in an Electron-free module so it can be executed
  // by the suite: test/mcpMesh.test.mjs drives it against a real temp tree.
  const resolver = read('src/main/mcpResolve.ts');

  assert.match(resolver, /export function findRepoFile\(roots: string\[\], rel: string\)/, 'repo lookups go through one helper');
  assert.match(mcp, /function repoRoots\(\)/, 'the repo is found even when cwd is the install dir');
  assert.match(mcp, /resolveFleet\(resolveEnv\(\)\)/, 'the main process builds its fleet from the resolver');
  // The Revit server only wins when its dependency is present.
  assert.match(resolver, /node_modules', '@modelcontextprotocol', 'sdk'/);
  assert.ok(
    resolver.indexOf("'@modelcontextprotocol'") < resolver.indexOf("const resRoot = path.join(env.resourcesPath, 'revit-mcp-server')"),
    'the runnable repo copy must be tried before the dependency-less snapshot',
  );
  // A path that Node cannot execute must never be handed to the spawner.
  assert.doesNotMatch(resolver + mcp, /path\.join\([^)]*'src', 'index\.ts'\)/);
});

// A stored control with no consumer is a lie in the interface: the Appearance font
// slider wrote `appearance.fontSize` for months while nothing read it, so the number
// moved and the UI never scaled. Every persisted appearance value gets a reader.
test('no appearance control is an orphan', () => {
  const provider = read('src/renderer/theme/ThemeProvider.tsx');
  const globals = read('src/renderer/styles/globals.css');
  const settings = read('src/renderer/routes/Settings.tsx');

  assert.match(settings, /appearance: \{ \.\.\.settings\.appearance, fontSize:/, 'the Appearance slider still writes fontSize');
  assert.match(provider, /applyUiScale\(fontSize\)/, 'ThemeProvider applies the persisted size');
  // Applied as a real page-zoom factor in the main process — the primitive that
  // scales text and layout together and keeps 100vh equal to the window.
  assert.match(text.uiScale, /setUiZoom/, 'the renderer scales through the bridge');
  assert.match(text.mainIndex, /ipcMain\.handle\('ui:set-zoom'/, 'main owns the zoom factor');
  assert.match(text.mainIndex, /setZoomFactor/, 'applied as a page zoom factor');
  assert.match(text.preload, /setUiZoom:/, 'the bridge is exposed');
  assert.match(text.types, /setUiZoom/, 'the bridge is typed');
  // Visible where it is used, and the dead variable stays dead.
  assert.match(text.titleBar, /fontSize: clampUiFont\(fontPx [+-] 1\)/, 'the title bar writes the same field');
  // The chat body has a scale of its own, and the step is monotonic: A+ always
  // grows the text. The old control cycled, so its A+ button shrank it.
  assert.match(text.uiScale, /chatFontStep/, 'the chat size step lives with the interface scale');
  assert.match(text.chat, /CHAT_FONT_PX/, 'the chat reads the shared chat scale');
  assert.match(text.chat, /bumpChatFont\(-1\)/, 'the chat control steps down');
  assert.match(text.chat, /bumpChatFont\(1\)/, 'the chat control steps up');
  assert.ok(!text.chat.includes('const next: FontSize = fontScale'), 'the cyclic chat control must not come back');
  // v1.13: a control that is already at its end reads as a broken control, and
  // that exact state was measured on the shipped build (chat 16px with A+ disabled
  // and the interface capped at 18px). Both scales step further now, and the end
  // state is derived from the scale, so a new step can never leave a dead button.
  assert.match(text.uiScale, /UI_FONT_MAX = 20/, 'the interface scale reaches 20px');
  assert.match(text.uiScale, /CHAT_FONT_PX[^}]*xl: 18/, 'the chat scale has a step above lg');
  assert.match(text.chat, /chatFontStep\(fontScale, 1\) === fontScale/, 'A+ derives its end state from the scale');
  assert.match(text.chat, /chatFontStep\(fontScale, -1\) === fontScale/, 'A- derives its end state from the scale');
  assert.match(text.settings, /\['sm', 'md', 'lg', 'xl'\] as const/, 'Settings offers every chat step');
  assert.match(text.settings, /max="20"/, 'the Settings slider covers the same range');
  assert.match(text.statusBar, /UI \{fontPx\}px/, 'the applied size is readable');
  assert.ok(!globals.includes('--ui-font-size'), 'the dead CSS variable must not come back');
});

test('task mode is wired end to end: switch → decompose → plan/build → suggestions', () => {
  needs([
    ['chat', 'TASK_MODES'],
    ['chat', 'sendTask(text)'],
    ['chat', 'taskProgress(convTasks)'],
    ['chat', 'STATUS_GLYPH'],
    ['chat', 'lastTurn.suggestions'],
    ['store', 'sendTask: async (brief)'],
    ['store', 'phasesFor(mode)'],
    ['store', 'decomposePrompt(trimmed)'],
    ['store', 'fallbackSuggestions(finalTasks'],
    ['store', 'isTaskItem'],
    ['taskRunner', "if (mode === 'plan') return ['plan']"],
  ]);
  // A task that cannot run is blocked or failed — never silently done.
  assert.match(text.store, /status = blocked \? 'blocked' : 'failed'/, 'a permission denial must not read as success');
  assert.match(text.store, /Permission OFF|power switch/i, 'the blocked reason is recognised from the real denial text');
  // The three modes exist and the panel renders every status.
  for (const id of ['plan', 'build', 'plan+build']) assert.ok(text.taskRunner.includes(`id: '${id}'`), `mode ${id} missing`);
  for (const st of ['pending', 'planning', 'building', 'done', 'failed', 'blocked']) {
    assert.ok(new RegExp(`\\b${st}:`).test(text.taskRunner), `the shared table has no glyph for ${st}`);
  }
  // One table, two surfaces: the chat panel and the Tasks register read it, so a
  // status can never be drawn two different ways.
  assert.match(text.chat, /STATUS_GLYPH/, 'the chat panel renders the shared glyph table');
  assert.match(text.tasks, /STATUS_GLYPH/, 'the Tasks register renders the same table');
  assert.match(text.tasks, /taskProgress\(all\)/, 'the register counts with the same function as the panel');
  assert.ok(!text.tasks.includes('Tasks from AI agent runs will appear here'), 'the Tasks page must not be the old stub');
});

test('TensorX is a real preset with an honest endpoint note', () => {
  assert.match(text.presets, /key: 'tensorx'/, 'the preset exists');
  assert.match(text.presets, /https:\/\/api\.tensorx\.ai\/v1/, 'the OpenAI-compatible base URL is used');
  assert.match(text.presets, /nex-agi\/nex-n2\.5-pro:free/, 'the model actually in use is the default');
  assert.match(text.mainModels, /export const TENSORX_BASE_URL = 'https:\/\/api\.tensorx\.ai\/v1'/, 'main knows the same base URL');
  assert.match(text.mainModels, /function detectSkKey/, 'an sk- key is not silently attributed to one vendor');
  assert.match(text.mainModels, /HTTP 000/, 'the measured state of the endpoint is recorded, not glossed over');
});

// Floating surfaces: one layer scale, and the run's task list OUT of the message
// flow (reported twice: the list appeared inside the chat and painted under it).
test('floating surfaces live on one layer scale, and the task list is its own column', () => {
  needs([
    ['shell', '--z-tb: 30'],
    ['shell', '.os-pane { z-index: var(--z-content); }'],
    ['shell', '.os-pop-host { position: relative; z-index: var(--z-head); }'],
    ['shell', '.os-pop { z-index: var(--z-pop); }'],
    ['shell', '.os-taskpanel {'],
    ['shell', '.os-taskrail {'],
    ['chat', 'os-taskpanel os-taskrail'],
    ['titleBar', 'os-pop'],
    ['titleBar', 'os-pop-host'],
    ['themePicker', 'os-pop'],
    ['chat', 'os-pop-host'],
    ['chat', 'os-taskpanel'],
    ['chat', 'setTasksOpen'],
  ]);
  // The reported bug: under the Glass surface the title bar's backdrop-filter gave
  // it a stacking context, and its ad-hoc z-50 menu was trapped below the chat's
  // z-10 panes. The bar is now positioned on a named layer above them, so no menu
  // can land under the pane it opens over.
  expectAll([
    ['the title bar owns a layer', /\.tb \{[\s\S]*?position: relative;[\s\S]*?z-index: var\(--z-tb/.test(text.shell)],
    ['the task list is a real column with a bounded width', /\.os-taskrail \{[\s\S]*?width: min\(300px, 34vw\);/.test(text.shell)],
    ['the task list no longer imposes a viewport band', !/\.os-taskpanel \{[\s\S]*?max-height: 34vh/.test(text.shell)],
    ['the task panel scrolls inside itself', /\.os-taskpanel > ul \{[\s\S]*?overflow-y: auto/.test(text.shell)],
    // v1.13: the task list is a drawer inside the message pane's own box. Order in
    // source is order in the DOM — messages, then the drawer, then the composer —
    // so the drawer covers neither the pane it floats over nor the composer, which
    // is a sibling of that box. Measured cause: as a 300px column it halved the
    // chat width for a whole run ("the tasks are inside the chat").
    ['the task drawer floats inside the message pane', text.chat.includes('os-taskrail-drawer')
      && /\.os-taskrail-drawer \{[\s\S]*?position: absolute;/.test(text.shell)],
    ['the drawer is rendered after the messages and before the composer',
      text.chat.indexOf('{/* ---- Messages ---- */}') < text.chat.indexOf('os-taskpanel os-taskrail')
      && text.chat.indexOf('os-taskpanel os-taskrail') < text.chat.indexOf('{/* ---- Composer ---- */}')],
    // The live audit measures the drawer against the composer with a 1px
    // tolerance: a float edge that kisses the composer is contact, not
    // coverage (overlap > 1, not > 0).
    ['the drawer is toggled by the header chip and by its own close button',
      text.chat.includes('aria-expanded={tasksOpen}') && text.chat.includes('setTasksOpen(false)')],
    ['the drawer/composer audit tolerates edge contact, not overlap',
      text.audit.includes('Math.min(rs.bottom, cb.bottom) - Math.max(rs.top, cb.top) > 1')],
  ]);
  // No floating surface invents its own number any more.
  bans([
    ['titleBar', 'z-50'],
    ['themePicker', 'z-50'],
    ['chat', 'z-50'],
    ['chat', 'z-10'],
    ['toast', 'z-50'],
    ['drawer', 'z-40'],
    ['dialog', 'z-50'],
  ]);
});

// Images both ways: generation (bytes or an honest refusal) and attachment
// (paste / drop / pick), wired through the same power switches as every tool.
test('images: generation and attachment are wired end to end, and never faked', () => {
  needs([
    ['mainAi', "ipcMain.handle('ai:image'"],
    ['mainAi', 'export function extractImages'],
    ['mainAi', 'function generateImage'],
    ['preload', 'aiImage:'],
    ['preload', 'imageSave:'],
    ['types', 'aiImage'],
    ['types', 'ImageResult'],
    ['loop', "name: 'image_generate'"],
    ['loop', "requirePermission('images')"],
    ['loop', 'export interface GeneratedImageTurn'],
    ['permissions', "key: 'images'"],
    ['store', 'images?: string[]'],
    ['chat', 'GeneratedImageCard'],
    ['chat', 'function imageSourceIn'],
    ['chat', 'onPasteImages'],
    ['chat', 'onDropImages'],
  ]);
  expectAll([
    // A refusal is a value the UI can act on, not an exception nobody sees.
    ['a credential refusal is flagged', /needsAuth\?: boolean/.test(text.mainAi)],
    ['the provider error text is passed through', /function providerError/.test(text.mainAi)],
    ['the tool is auto-documented to the model', /TOOL_CATALOG_BLOCK = TOOLS\.map/.test(text.loop)],
    ['a generated image is rendered with its bytes', /turn\.image && <GeneratedImageCard/.test(text.chat)],
    ['attached images are rendered on the user turn', /turn\.images && turn\.images\.length/.test(text.chat)],
    ['attachments ride as real content parts', /userContent: \[\{ type: 'text' as const, text: trimmed \}/.test(text.store)],
    ['the save target is the configured output folder', /workspace as \{ outputDir\?: unknown \}/.test(text.loop)],
  ]);
  // The one thing that must never exist: pixels conjured without a provider.
  bans([
    ['mainAi', 'TODO: generate image'],
    ['loop', 'placeholder image'],
    ['chat', 'fake image'],
  ]);
});
