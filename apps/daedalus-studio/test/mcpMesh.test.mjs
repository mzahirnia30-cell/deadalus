// mcpMesh.test.mjs — the MCP fleet's promises, asserted against real code.
//
// Two halves:
//   1. BEHAVIOUR — src/main/mcpResolve.ts is bundled with esbuild (the same way
//      agentSim builds the loop) and driven against a temp repo tree, so the
//      resolution rules and chain bindings are executed, not described.
//   2. WIRING — source pins for the parts that need a live Electron process:
//      the IPC surface, the bridge, the route/rail/palette entries, the chat
//      handoff, and the inspector's layout contract.
//
// The failures these lock down are the ones the user reported: eight built-ins
// persisted as `enabled:false`, `architecture-mcp` handed to npx, FastMCP
// servers handed to a python that cannot import fastmcp, an MCP agent that
// never called a tool, a Run gate that only ever printed one canned sentence,
// and an inspector whose last tab was cut off with no way to scroll to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const esbuild = require('esbuild');
const bundlePath = path.join(os.tmpdir(), 'daedalus-mcpResolve-' + process.pid + '.cjs');
esbuild.buildSync({
  entryPoints: [path.join(root, 'src/main/mcpResolve.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: bundlePath,
  logLevel: 'silent',
});
const R = require(bundlePath);
test.after(() => { try { fs.unlinkSync(bundlePath); } catch { /* temp */ } });

/** A throwaway repo tree so resolution is exercised on files that really exist. */
function tmpTree(spec) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daedalus-fleet-'));
  for (const rel of spec) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, 'x');
  }
  return dir;
}
const env = (dir, extra = {}) => ({ roots: [dir], packaged: false, resourcesPath: '', pythonBin: 'PY', ...extra });

test('a server definition names what this machine can actually run', () => {
  // 1. The repo copy wins over anything else, and it is the file that exists.
  const withRepo = tmpTree(['architecture-mcp/mcp-stdio.js', 'architecture-mcp/node_modules/x']);
  const fleet1 = R.resolveFleet(env(withRepo));
  assert.equal(fleet1['architecture-mcp'].command, 'node');
  assert.equal(fleet1['architecture-mcp'].args[0], path.join(withRepo, 'architecture-mcp', 'mcp-stdio.js'));
  assert.equal(fleet1['architecture-mcp'].cwd, path.join(withRepo, 'architecture-mcp'));

  // 2. With no runnable copy at all, npx is the honest last resort (never a
  //    path that does not exist, which is what produced spawn-time deaths).
  const empty = tmpTree([]);
  assert.deepEqual(R.resolveFleet(env(empty))['architecture-mcp'], { command: 'npx', args: ['-y', 'architecture-mcp'] });

  // 3. FastMCP servers are handed the MEASURED interpreter, absolute path.
  const py = tmpTree(['training/ml-systems-mcp/server.py', 'mcp-servers/3d-gen-mcp/server.py']);
  const fleet2 = R.resolveFleet(env(py, { pythonBin: 'C:\\py312\\python.exe' }));
  assert.equal(fleet2['ml-systems-mcp'].command, 'C:\\py312\\python.exe');
  assert.equal(fleet2['ml-systems-mcp'].args[0], path.join(py, 'training', 'ml-systems-mcp', 'server.py'));
  assert.equal(fleet2['3d-gen-mcp'].command, 'C:\\py312\\python.exe');

  // 4. A server whose entry is absent is NOT registered — a row that cannot run
  //    is a lie in the interface.
  assert.ok(!('energyplus-mcp' in fleet2), 'a missing runtime must not appear in the fleet');
  assert.ok(!('mcp-navisworks' in fleet2), 'an SSE-only server cannot be a stdio entry');
});

test('the Revit bridge prefers a copy that can run, then the shipped bundle', () => {
  const withDeps = tmpTree([
    'mcp-servers-for-revit/server/node_modules/@modelcontextprotocol/sdk/index.js',
    'mcp-servers-for-revit/server/mcp-stdio.js',
  ]);
  const def = R.resolveFleet(env(withDeps))['revit-mcp'];
  assert.ok(def.args[0].endsWith(path.join('mcp-servers-for-revit', 'server', 'mcp-stdio.js')), 'the runnable repo copy wins');
  assert.ok(fs.existsSync(def.args[0]), 'the definition points at a file that exists');

  const bare = tmpTree(['mcp-servers-for-revit/server/build/index.js']);
  const shipped = R.resolveFleet(env(bare, { packaged: true, resourcesPath: path.join(bare, 'resources') }))['revit-mcp'];
  assert.ok(fs.existsSync(shipped.args[0]), 'packaged resolution also points at a real file');

  const nothing = tmpTree([]);
  assert.equal(R.resolveFleet(env(nothing))['revit-mcp'].command, 'npx', 'without any copy it says so honestly');
  // The rule the contract test in ui-contract also pins: never hand Node a .ts.
  assert.ok(!/\.ts'/.test(read('src/main/mcpResolve.ts')), 'no TypeScript entry may be spawned');
});

test('the FastMCP interpreter is measured, not assumed', () => {
  const candidates = R.pythonCandidates('C:\\local', 'C:\\home');
  assert.equal(candidates[0], path.join('C:\\local', 'Programs', 'Python', 'Python312', 'python.exe'), 'the known-good interpreter is tried first');
  assert.ok(candidates.includes('py') && candidates.includes('python'), 'bare names remain as fallbacks');

  const exists = (p) => p === 'A' || p === 'B';
  // A candidate that exists but cannot import fastmcp is skipped for one that can.
  assert.equal(R.pickPython(['A', 'B'], (b) => b === 'B', exists), 'B');
  // Nothing can import it: the first existing interpreter is still better than a
  // blind 'python' that may be a different runtime entirely.
  assert.equal(R.pickPython(['A', 'B'], () => false, exists), 'A');
  assert.equal(R.pickPython(['py', 'python'], () => false, exists), 'py');
  // A bare name is a PATH command: it is returned as-is rather than guessed at.
  assert.equal(R.pickPython(['gone'], () => false, exists), 'gone');
  // A missing absolute path cannot be run at all, so the bare fallback is used.
  assert.equal(R.pickPython(['C:\\nope\\python.exe'], () => false, exists), 'python');
});

test('a chain feeds one server step into the next, and a failure stops it', async () => {
  const seen = [];
  const call = async (server, tool, args) => {
    seen.push({ server, tool, args });
    if (tool === 'boom') throw new Error('MCP server "revit-mcp" is disabled — enable it in MCP Mesh');
    if (tool === 'stats') return JSON.stringify({ levels: [{ id: 42 }] });
    return '{"levels":[{"id":7}]}';
  };

  const ok = await R.runChainSteps([
    { server: 'revit-design-mcp', tool: 'preview_design', args: { prompt: 'villa' }, extract: 'json' },
    { server: 'revit-mcp', tool: 'create_level', args: { from: '{{prev.json.levels[0].id}}', note: 'designed as {{steps[0].json.levels[0].id}}' } },
  ], call);
  assert.equal(ok.ok, true);
  assert.equal(ok.steps.length, 2);
  // The binding really delivered the previous step's value, with its type intact.
  assert.deepEqual(seen[1].args, { from: 7, note: 'designed as 7' });

  // A refusal from any server stops the chain at that step, verbatim.
  const stopped = await R.runChainSteps([
    { server: 'revit-design-mcp', tool: 'preview_design', args: {}, extract: 'json' },
    { server: 'revit-mcp', tool: 'boom', args: {} },
    { server: 'revit-mcp', tool: 'stats', args: {} },
  ], call);
  assert.equal(stopped.ok, false);
  assert.equal(stopped.steps.length, 2, 'the step after the failure never ran');
  assert.match(stopped.error, /is disabled — enable it in MCP Mesh/);
  assert.equal(stopped.steps[1].ok, false);

  // `extract: json` on a non-JSON answer is a failure, not a silent pass.
  const badJson = await R.runChainSteps([{ server: 's', tool: 't', args: {}, extract: 'json' }], async () => 'not json');
  assert.equal(badJson.ok, false);
  assert.match(badJson.error, /was not JSON/);

  const noSteps = await R.runChainSteps([], call);
  assert.equal(noSteps.ok, false);
  assert.match(noSteps.error, /at least one step/);
});

test('extractors keep the raw truth and trim only as asked', () => {
  assert.deepEqual(R.extractText('a\nb\n\nc', 'lines').text, 'a\nb\nc');
  assert.equal(R.extractText('\n\n  hello\nworld', 'first-line').text, 'hello');
  assert.deepEqual(R.extractText('{"n":1}', 'json').json, { n: 1 });
  assert.equal(R.extractText('untouched', undefined).text, 'untouched');
  // Array indexing in a binding path is understood, not ignored.
  assert.equal(R.pickJsonPath({ levels: [{ id: 9 }] }, 'levels[0].id'), 9);
  assert.equal(R.pickJsonPath({ a: 1 }, 'a.b.c'), undefined);
});

test('the mesh is wired end to end: main → preload → types → route → rail → palette', () => {
  const mcp = read('src/main/mcp.ts');
  const preload = read('src/preload/index.ts');
  const types = read('src/renderer/types/electron.d.ts');
  const app = read('src/renderer/App.tsx');
  const sidebar = read('src/renderer/components/layout/Sidebar.tsx');
  const palette = read('src/renderer/components/command/CommandPalette.tsx');
  const index = read('src/main/index.ts');

  for (const channel of ['mcp:probe', 'mcp:probe-all', 'mcp:repair', 'mcp:start', 'mcp:stop', 'mcp:stop-all', 'mcp:chain']) {
    assert.ok(mcp.includes(`'${channel}'`), 'main must register ' + channel);
    assert.ok(preload.includes(`'${channel}'`), 'the preload allowlist must carry ' + channel);
  }
  for (const fn of ['mcpProbe', 'mcpProbeAll', 'mcpRepair', 'mcpStart', 'mcpStop', 'mcpStopAll', 'mcpChain', 'onMcpTraffic']) {
    assert.ok(preload.includes(fn + ':'), 'the bridge must expose ' + fn);
    assert.ok(types.includes(fn), 'the bridge must be typed: ' + fn);
  }
  assert.ok(preload.includes("'mcp:traffic'"), 'the traffic stream must be a subscribed channel');
  assert.ok(mcp.includes('resolveFleet'), 'the fleet comes from the measured resolver');
  // Enabled-by-default with persisted truth: a fleet shipped "off" was the bug.
  assert.match(mcp, /for \(const id of Object\.keys\(BUILTIN_SERVERS\)\) defaults\[id\] = true/);
  // Repair is probe-gated: only a server that answers tools/list is switched on.
  assert.match(mcp, /if \(p\.ok\) enabled\.push\(p\.id\)/);
  assert.match(mcp, /else skipped\.push\(\{ id: p\.id, reason: p\.error/);
  // The aggregate catalog asks the servers in parallel instead of serially.
  assert.match(mcp, /await Promise\.all\(enabled\.map/);
  // Children must not outlive the app, and the fleet is reconciled exactly ONCE
  // per version — never on every boot, so a deliberate "off" stays off.
  assert.ok(index.includes('stopAllMcpServers'), 'quit stops the fleet');
  assert.match(index, /if \(mcpMigrationPending\(\)\) \{[\s\S]*repairMcpServers\(\)[\s\S]*markMcpMigrated\(\)/, 'boot reconciles the fleet once, then records it');
  assert.match(mcp, /export const MCP_MIGRATION_VERSION = '1\.12\.0'/);
  assert.match(mcp, /loadSettings\(\)\.mcpMigration !== MCP_MIGRATION_VERSION/);

  // Route, rail and palette all move together: Validation is gone, the mesh is in.
  assert.ok(app.includes("path=\"mcp\"") && app.includes('<McpMesh />'));
  assert.ok(!app.includes('Validation'), 'the Validation screen must be gone');
  assert.ok(sidebar.includes("path: '/mcp'") && !sidebar.includes("'/validation'"));
  assert.ok(palette.includes("path: '/mcp'") && !palette.includes("'/validation'"));
  assert.ok(fs.existsSync(path.join(root, 'src/renderer/routes/McpMesh.tsx')));
  assert.ok(!fs.existsSync(path.join(root, 'src/renderer/routes/Validation.tsx')), 'the fake gate page is deleted');
  assert.ok(!fs.existsSync(path.join(root, 'src/renderer/services/validationGates.ts')), 'the fake gate engine is deleted');
});

test('an MCP agent calls a real tool, and the run record is honest', () => {
  const store = read('src/renderer/stores/agentTeamStore.ts');
  const teams = read('src/renderer/routes/AgentTeams.tsx');
  // The agent's own tool, with its own args — not a catalog count.
  assert.match(store, /window\.electronAPI\.callMCP\(agent\.mcpServer, agent\.mcpTool, agent\.mcpArgs \|\| \{\}\)/);
  assert.ok(!store.includes('MCP registry check'), 'counting tools is not calling one');
  assert.match(store, /throw new Error\(agent\.name \+ ' has no MCP tool declared/);
  // One record per agent per batch (runAllAgents used to push a second, empty one).
  const runAll = store.slice(store.lastIndexOf('runAllAgents: async'));
  assert.ok(!/set\(\(s\) => \(\{ runs: \[run, \.\.\.s\.runs\] \}\)\)/.test(runAll), 'the batch must not duplicate a run record');
  // Only the running agent spins: the card reads its own flag, never the batch's.
  assert.match(teams, /busy=\{runningAgentIds\.has\(agent\.id\)\}/);
  const cardJsx = teams.slice(teams.indexOf('<AgentCard'), teams.indexOf('/>', teams.indexOf('<AgentCard')));
  assert.ok(cardJsx.includes('busy='), 'the card must receive its own busy flag');
  assert.ok(!cardJsx.includes('disabled='), 'a running agent must not disable every card');
});

test('the context inspector is a bounded pane with one real scroller', () => {
  const inspector = read('src/renderer/components/chat/ContextInspector.tsx');
  const chat = read('src/renderer/routes/Chat.tsx');
  // The pane owns its height and clips, so nothing can bleed over the chat.
  assert.match(inspector, /h-full min-h-0 overflow-hidden flex flex-col/);
  // Exactly one scroll container, with overscroll contained and room at the end.
  // Counted in rendered class lists only — the file comments name the rule too.
  const scrollers = inspector.match(/className="[^"]*overflow-y-auto/g) || [];
  assert.equal(scrollers.length, 1, 'the pane must have exactly one scroll container');
  assert.match(inspector, /flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-8/);
  // Five tabs in 300 px clipped the last one: an equal-cell grid cannot.
  assert.match(inspector, /grid grid-cols-3 gap-1/);
  assert.ok(!/flex gap-1 px-2 pb-1/.test(inspector), 'the proportional tab strip must not come back');
  assert.match(inspector, /aria-pressed=\{tab === t\.id\}/);
  // The mesh hands its proven chain to the composer, which consumes it once.
  assert.match(chat, /consumeChatDraft\(\)/);
});
