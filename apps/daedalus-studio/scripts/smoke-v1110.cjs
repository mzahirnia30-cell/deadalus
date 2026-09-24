// smoke-v1110.cjs — built-artifact smoke for v1.11.0 (supersedes smoke-v1101).
//
// Runs against the BUILT output (npm run build first): the gates here are the
// three v1.11 workstreams as they actually ship — the IPC allowlist in the
// compiled preload, the offline co-pilot strings in the minified renderer
// bundle, and the VAD model/resources on disk. Source-level contracts live in
// test/vadContract, test/experienceLoop, test/offlineCopilot; this script only
// proves the built app carries them.
const fs = require('fs');
const path = require('path');
const root = 'C:\\Users\\Mohammadamain\\Desktop\\deadalus\\apps\\daedalus-studio';
const fail = (msg) => { console.error('SMOKE FAIL: ' + msg); process.exit(1); };

// ---- v1.10 carry-over: preload IPC gate (no self-recursion) ------------------
const distPreload = path.join(root, 'dist', 'preload', 'index.js');
if (!fs.existsSync(distPreload)) fail('dist/preload/index.js missing — run npm run build');
const preload = fs.readFileSync(distPreload, 'utf8');
const seg = preload.slice(preload.indexOf('function inv('), preload.indexOf('function inv(') + 400);
const selfCalls = (preload.match(/return inv\(channel, \.\.\.args\);/g) || []).length;
const forwards = (preload.match(/ipcRenderer\.invoke\(channel, \.\.\.args\)/g) || []).length;
if (selfCalls !== 0 || forwards < 1) fail(`built preload recursion gate: selfCalls=${selfCalls} forwards=${forwards}`);
console.log('SMOKE PASS  preload IPC gate (forwards, no self-recursion)');

// ---- v1.11 A: the offline probe channel is allow-listed in the BUILT preload -
if (!preload.includes("'local:probe'") && !preload.includes('"local:probe"')) fail('built preload allowlist has no local:probe');
if (!/localProbe/.test(preload)) fail('built preload does not expose localProbe');
console.log('SMOKE PASS  local:probe allow-listed + exposed in built preload');

// ---- v1.11 A: VAD wiring in the built main process --------------------------
// dist/main is a flat dir of per-module outputs (index.js, stt.js, localAI.js…).
const mainDir = path.join(root, 'dist', 'main');
if (!fs.existsSync(path.join(mainDir, 'index.js'))) fail('dist/main/index.js missing');
let main = '';
for (const f of fs.readdirSync(mainDir)) if (f.endsWith('.js')) main += fs.readFileSync(path.join(mainDir, f), 'utf8');
for (const token of ['DAEDALUS_VAD_MODEL', 'stt:status', 'stt:transcribe', 'local:probe']) {
  if (!main.includes(token)) fail(`built main missing: ${token}`);
}
console.log('SMOKE PASS  VAD model path + STT channels + local:probe handler in built main');

// ---- v1.11 A: the Silero model actually ships in resources ------------------
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const res = (pkg.build || {}).extraResources || [];
const vadRule = JSON.stringify(res);
if (!vadRule.includes('*.onnx')) fail('build.extraResources does not ship *.onnx');
const onnx = path.join(root, 'python', 'silero_vad.onnx');
if (!fs.existsSync(onnx)) fail('python/silero_vad.onnx missing on disk');
const size = fs.statSync(onnx).size;
if (size < 100_000) fail(`silero_vad.onnx suspiciously small (${size} B)`);
console.log(`SMOKE PASS  silero_vad.onnx present (${size} B) and shipped by extraResources`);

// ---- v1.11 B: the learning loop hooks are in the built renderer -------------
const assets = path.join(root, 'dist', 'renderer', 'assets');
let bundle = '';
for (const f of fs.readdirSync(assets)) if (f.endsWith('.js')) bundle += fs.readFileSync(path.join(assets, f), 'utf8');
if (!bundle) fail('renderer bundle is empty');
// The minifier renames identifiers, but string LITERALS survive (raw or as
// \uXXXX escapes). Extract experienceLearning's Persian prompt literals from
// source and require them in the bundle — that proves the learning-loop module
// was bundled, not tree-shaken away.
const expSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'services', 'cognition', 'experienceLearning.ts'), 'utf8');
const unicodeEscape = (s) => s.split('').map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
const expLits = [...new Set([...expSrc.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]).filter((x) => /[؀-ۿ]/.test(x) && x.length > 10))];
const expHits = expLits.filter((x) => bundle.includes(x) || bundle.includes(unicodeEscape(x)));
if (expHits.length < 2) fail(`experienceLearning literals in bundle: ${expHits.length}/${expLits.length} (module not shipped?)`);
const agentLoopSrc = fs.readFileSync(path.join(root, 'src', 'renderer', 'services', 'agentLoop.ts'), 'utf8');
for (const token of ['reflectOnRun(', 'learnFromUserTurn(']) {
  if (!agentLoopSrc.includes(token)) fail(`agentLoop source missing: ${token}`);
}
console.log(`SMOKE PASS  learning-loop hooks wired in agentLoop, shipped in bundle (${expHits.length}/${expLits.length} literals)`);

// ---- v1.11 C: offline co-pilot in the built renderer ------------------------
// 'lm-studio-local' = the rescue-defeating dummy key; both candidate ports must
// survive minification so the multi-port probe can run in production.
for (const token of ['lm-studio-local', '127.0.0.1:1234', '127.0.0.1:1235']) {
  if (!bundle.includes(token)) fail(`renderer bundle missing offline co-pilot token: ${token}`);
}
console.log('SMOKE PASS  offline co-pilot (keyed local provider + both probe ports) shipped in bundle');

// ---- carry-over: voice/chatStore source contracts ---------------------------
const voice = fs.readFileSync(path.join(root, 'src', 'renderer', 'services', 'voice.ts'), 'utf8');
for (const token of ['export function speakUntilDone', 'export async function recordToWhisper', 'sttTranscribe']) {
  if (!voice.includes(token)) fail('voice service source missing: ' + token);
}
const store = fs.readFileSync(path.join(root, 'src', 'renderer', 'stores', 'chatStore.ts'), 'utf8');
for (const token of ['pendingByConv', 'agentQuestion', 'drainPending', 'onAskUser', 'streamBridge', 'offlineFallbackFor']) {
  if (!store.includes(token)) fail('chatStore source missing: ' + token);
}
if (!bundle.includes('sttTranscribe') && !bundle.includes('stt:transcribe')) fail('renderer bundle has no STT bridge reference');
console.log('SMOKE PASS  voice + queue + question + offline-retry wiring present (source) and shipped (bundle)');

console.log('SMOKE v1.11.0 ALL PASS');
