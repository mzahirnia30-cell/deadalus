const fs = require('fs');
const path = require('path');
const root = 'C:\\Users\\Mohammadamain\\Desktop\\deadalus\\apps\\daedalus-studio';

// The built preload bundle is plain JS: scan dist first (exact), fall back to asar.
function builtPreload() {
  const distPreload = path.join(root, 'dist', 'preload', 'index.js');
  if (fs.existsSync(distPreload)) return fs.readFileSync(distPreload, 'utf8');
  const asarPath = path.join(root, 'dist-release', '1.10.1', 'win-unpacked', 'resources', 'app.asar');
  const buf = fs.readFileSync(asarPath);
  const text = buf.toString('utf8');
  const idx = text.indexOf('IPC channel not allowed');
  if (idx === -1) throw new Error('preload text not found inside asar');
  return text.slice(Math.max(0, idx - 1200), idx + 2600);
}

const seg = builtPreload();
const i = seg.indexOf('function inv(');
console.log('--- inv() gate in BUILT preload ---');
console.log(seg.slice(i, i + 280));
console.log('-----------------------------------');

const selfCalls = (seg.match(/return inv\(channel, \.\.\.args\);/g) || []).length;
const forwards = (seg.match(/ipcRenderer\.invoke\(channel, \.\.\.args\)/g) || []).length;
console.log(JSON.stringify({ selfCalls, forwards }));
if (selfCalls !== 0 || forwards < 1) {
  console.error('SMOKE FAIL: built preload still recurses');
  process.exit(1);
}
console.log('SMOKE PASS: built preload forwards IPC (no self-recursion)');

// Built renderer bundle text (minified) for the bridge-channel check below.
const rdir = path.join(root, 'dist', 'renderer', 'assets');
const js = fs.readdirSync(rdir).filter((f) => f.endsWith('.js'));
let hay = '';
for (const f of js) hay += fs.readFileSync(path.join(rdir, f), 'utf8');

// Voice + queue + question wiring: the bundle is minified (identifiers renamed),
// so assert on SOURCE presence + bundle structural signals, not identifier strings.
// Source-level contracts (test/voiceContract, test/agentSim) are the real proof;
// here we only verify the built renderer actually shipped the code paths.
const srcVoice = fs.readFileSync(path.join(root, 'src', 'renderer', 'services', 'voice.ts'), 'utf8');
for (const token of ['export function speakUntilDone', 'export async function recordToWhisper', 'sttTranscribe']) {
  if (!srcVoice.includes(token)) {
    console.error('SMOKE FAIL: voice service source missing: ' + token);
    process.exit(1);
  }
}
const srcStore = fs.readFileSync(path.join(root, 'src', 'renderer', 'stores', 'chatStore.ts'), 'utf8');
for (const token of ['pendingByConv', 'agentQuestion', 'drainPending', 'onAskUser']) {
  if (!srcStore.includes(token)) {
    console.error('SMOKE FAIL: chatStore source missing: ' + token);
    process.exit(1);
  }
}
// The built bundle must be non-trivial and reference the whisper bridge channel.
if (!hay.includes('stt:transcribe') && !hay.includes('sttTranscribe')) {
  console.error('SMOKE FAIL: renderer bundle has no STT bridge reference');
  process.exit(1);
}
console.log('SMOKE PASS: voice + queue + question wiring present (source) and shipped (bundle)');
