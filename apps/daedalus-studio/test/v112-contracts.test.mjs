// v112-contracts.test.mjs — v1.12 wiring contracts: voice relay in the send
// path, supervisor verdicts on finished tasks, and Hub slash commands.
// Source-level (same style as voiceContract): pins the wiring a regression
// would silently break — a UI label alone is not proof the path is connected.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('voice transcript passes through the local formulator before the main API', () => {
  const chat = read('src/renderer/routes/Chat.tsx');
  assert.match(chat, /relayVoiceTurn/, 'Chat must call the voice relay');
  const relay = read('src/renderer/services/voiceRelay.ts');
  assert.match(relay, /DAEDALUS-Local/, 'the relay must frame the turn as the local peer');
  // No silent downgrade: failures announce the direct send.
  assert.match(chat, /رونویسی مستقیم رفت/, 'relay fallback must be announced');
});

test('relay failure matrix is honest: every branch carries its reason', () => {
  const relay = read('src/renderer/services/voiceRelay.ts');
  assert.match(relay, /relayed: false/, 'non-relayed outcomes must exist');
  assert.match(relay, /localChat bridge missing/, 'missing bridge is its own reason');
  assert.match(relay, /local model unreachable/, 'probe failure is its own reason');
  assert.match(relay, /no usable text/, 'empty local answer is its own reason');
});

test('every finished task gets a supervisor verdict written back onto it', () => {
  const store = read('src/renderer/stores/chatStore.ts');
  assert.match(store, /superviseTask/, 'the board must run on finished tasks');
  assert.match(store, /supervision: superviseTask/, 'the verdict must land on the task itself');
  const report = read('src/renderer/services/taskRunner.ts');
  assert.match(report, /t\.supervision\.stamp/, 'the report must print the task stamp');
  assert.match(report, /ناظرتسک/, 'flagged tasks must be named in the report');
});

test('Hub slash commands reach the main-process bridges', () => {
  const slash = read('src/renderer/services/slashCommands.ts');
  assert.match(slash, /\/skills search/, 'search subcommand must be documented');
  assert.match(slash, /hubSearch/, 'search must call the Hub bridge');
  assert.match(slash, /hubInstall/, 'get must call the install bridge');
  assert.match(slash, /hubData/, 'data must call the dataset bridge');
});

test('Hub IPC + preload surface exists for all three bridges', () => {
  const main = read('src/main/skills.ts');   // single registrar: skills.ts owns the hub channels
  assert.match(main, /skills:hub-search/, 'search handler must be registered');
  assert.match(main, /skills:hub-install/, 'install handler must be registered');
  assert.match(main, /skills:hub-data/, 'dataset handler must be registered');
  const index = read('src/main/index.ts');
  assert.match(index, /registerSkillsHandlers()/, 'index.ts must invoke the registrar');
  assert.doesNotMatch(index, /skills:hub-/, 'index.ts must never re-register hub channels');
  const preload = read('src/preload/index.ts');
  assert.match(preload, /hubSearch/, 'preload must expose search');
  assert.match(preload, /hubInstall/, 'preload must expose install');
  assert.match(preload, /hubData/, 'preload must expose dataset pull');
});

test('dataset pull is binary-safe: parquet/arrow never pass through text()', () => {
  const hub = read('src/main/skillHub.ts');
  assert.match(hub, /arrayBuffer/, 'binary-capable download path must exist');
  assert.match(hub, /actual > cap/, 'oversize files are judged by real bytes, not text length');
});
