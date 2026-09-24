// db-smoke.test.mjs — runs the SHIPPED main-process database (dist/main/db.js)
// headlessly, with `electron` replaced by a stub.
//
// Why this test exists: the previous driver (better-sqlite3) shipped a native
// binary that aborted the process inside its constructor — the app died before a
// window and no JS error was ever observable. A test that merely imports the
// module cannot catch that, because the death happens on first use. So this test
// actually opens the database, writes, reads, reopens from disk and asserts the
// values survived. If the driver ever becomes native again (or a .node file
// sneaks into the package), the process in this test dies or the assertions
// fail — either way the regression is visible before it reaches a user.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);

const DB_JS = path.join(root, 'dist', 'main', 'db.js');

function makeElectronStub(userData) {
  const handlers = new Map();
  return {
    handlers,
    app: {
      getPath: (name) => (name === 'userData' ? userData : path.join(userData, name)),
      getVersion: () => '0.0.0-test',
      isReady: () => true,
    },
    ipcMain: {
      handle: (channel, fn) => handlers.set(channel, fn),
    },
  };
}

/** Load dist/main/db.js with `electron` stubbed; returns the module + ipc stub. */
function loadDb(userData) {
  const stub = makeElectronStub(userData);
  const original = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return { app: stub.app, ipcMain: stub.ipcMain };
    if (request === './dbSchema') {
      // same directory as dist/main/db.js
      return original.call(this, path.join(path.dirname(DB_JS), 'dbSchema.js'), parent, isMain);
    }
    return original.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[require.resolve(DB_JS)];
    const mod = require(DB_JS);
    return { mod, stub };
  } finally {
    Module._load = original;
  }
}

/** db:op wrapper that fails loudly instead of silently returning {ok:false}. */
async function op(stub, name, payload = {}) {
  const handler = stub.handlers.get('db:op');
  assert.ok(handler, 'db:op handler not registered');
  const res = await handler(null, name, payload);
  assert.equal(res.ok, true, `db op ${name} failed: ${res.error}`);
  return res.data;
}

function tempDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `daedalus-db-${label}-`));
}

test('compiled database: schema, writes, reads and persistence across restarts', async () => {
  assert.ok(fs.existsSync(DB_JS), 'dist/main/db.js missing — run `npm run build:main` first');
  const userData = tempDir('persist');

  const first = loadDb(userData);
  first.mod.registerDbIpc();

  const health = await first.stub.handlers.get('db:health')();
  assert.equal(health.ok, true, 'health check failed: ' + health.driverError);
  assert.equal(health.tables, 9, 'expected 9 agent tables, got ' + health.tables);
  assert.ok(health.path.endsWith('agent.db'), 'unexpected db path ' + health.path);

  const run = await op(first.stub, 'run/start', { task: 'smoke', provider: 'kilo', model: 'anthropic/claude-sonnet-4.5' });
  assert.match(run.id, /^run_/);
  await op(first.stub, 'run/finish', { runId: run.id, status: 'done', steps: 3, tokensIn: 120, tokensOut: 80 });
  await op(first.stub, 'tool/log', { runId: run.id, tool: 'design_preview', args: { seed: 7 }, ok: true, ms: 42, resultSummary: 'concept' });
  await op(first.stub, 'token/log', { runId: run.id, provider: 'kilo', model: 'm', tokensIn: 120, tokensOut: 80 });

  // lesson upsert must be idempotent and raise weight/hits
  const l1 = await op(first.stub, 'lesson/upsert', { rule: 'always attach folder first', weight: 1 });
  const l2 = await op(first.stub, 'lesson/upsert', { rule: 'always attach folder first', weight: 1 });
  assert.equal(l1.id, l2.id, 'lesson upsert created a duplicate row');
  assert.ok(Number(l2.hits) > Number(l1.hits), 'lesson hits did not increase');
  assert.ok(Number(l2.weight) > Number(l1.weight), 'lesson weight did not increase');

  // facts are unique on (subject, predicate, object)
  await op(first.stub, 'fact/add', { subject: 'DNB', predicate: 'floors', object: '17' });
  await op(first.stub, 'fact/add', { subject: 'DNB', predicate: 'floors', object: '17' });
  const facts = await op(first.stub, 'fact/list', { subject: 'DNB' });
  assert.equal(facts.length, 1, 'fact uniqueness is broken');

  const summary = await op(first.stub, 'token/summary');
  assert.equal(Number(summary.last24h.tin), 120);
  assert.equal(Number(summary.allTime.tout), 80);

  // The on-disk file must exist after a flush (a quit would do exactly this).
  const flush = first.mod.flushDb();
  assert.equal(flush.ok, true, 'flush failed: ' + flush.error);
  const dbFile = path.join(userData, 'daedalus', 'agent.db');
  assert.ok(fs.existsSync(dbFile), 'agent.db was not written to disk');
  assert.ok(fs.statSync(dbFile).size > 0, 'agent.db is empty');
  assert.ok(!fs.existsSync(dbFile + '.tmp'), 'temporary flush file left behind');

  // Restart: a brand-new module instance must see the previous data.
  const second = loadDb(userData);
  second.mod.registerDbIpc();
  const runs = await op(second.stub, 'run/list', { limit: 10 });
  assert.equal(runs.length, 1, 'run did not survive a restart');
  assert.equal(runs[0].status, 'done');
  assert.equal(Number(runs[0].tokens_in), 120);
  const decisions = await op(second.stub, 'decision/list', {});
  assert.equal(Array.isArray(decisions), true);
  const tools = await op(second.stub, 'tool/list', {});
  assert.equal(tools.length, 1);
  assert.equal(tools[0].tool, 'design_preview');
});

test('a corrupt database file is quarantined, never deleted, and boot continues', async () => {
  const userData = tempDir('corrupt');
  fs.mkdirSync(path.join(userData, 'daedalus'), { recursive: true });
  const dbFile = path.join(userData, 'daedalus', 'agent.db');
  fs.writeFileSync(dbFile, Buffer.from('this is not a sqlite database at all, not even close'));

  const { mod, stub } = loadDb(userData);
  mod.registerDbIpc();

  const health = await stub.handlers.get('db:health')();
  assert.equal(health.ok, true, 'a corrupt file must not stop the database from working');
  assert.ok(health.quarantined, 'the corrupt file was not reported as quarantined');
  const leftovers = fs.readdirSync(path.join(userData, 'daedalus')).filter((f) => f.includes('.corrupt-'));
  assert.equal(leftovers.length, 1, 'corrupt file was not preserved for inspection');

  const run = await op(stub, 'run/start', { task: 'after quarantine' });
  assert.match(run.id, /^run_/, 'database unusable after quarantine');
});

test('driver stays native-free and the schema is the shipped one', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const banned of ['better-sqlite3', 'sqlite3', 'node-gyp', 'prebuild-install', 'node-gyp-build']) {
    assert.ok(!deps[banned], `${banned} is back in package.json — native modules can abort the app`);
  }
  assert.ok(deps['sql.js'], 'sql.js must be a declared dependency');

  // Check the actual code, not the prose: db.js legitimately documents why the
  // native driver was removed.
  const dbSource = fs.readFileSync(DB_JS, 'utf8');
  assert.ok(!/require\((['"])better-sqlite3\1\)/.test(dbSource), 'compiled db.js still requires the native driver');
  assert.ok(dbSource.includes("require('sql.js')") || dbSource.includes('require("sql.js")'), 'compiled db.js does not use sql.js');

  const mainSources = fs.readdirSync(path.join(root, 'src', 'main')).filter((f) => f.endsWith('.ts'));
  for (const file of mainSources) {
    const src = fs.readFileSync(path.join(root, 'src', 'main', file), 'utf8');
    assert.ok(!/require\(['"]better-sqlite3['"]\)/.test(src), `${file} requires the native driver`);
  }
});
