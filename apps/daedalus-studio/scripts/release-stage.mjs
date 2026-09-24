#!/usr/bin/env node
// release-stage.mjs — build the per-version release folder + the version ledger.
//
// Restores the dist-release/<version>/ convention first created for 1.7.6
// (Setup exe + portable + blockmap + win-unpacked + RELEASE-NOTES.md +
// SHA256SUMS.txt) and keeps `dist-release/latest.json` as the single source of
// truth for "the newest version to publish/apply". The ledger never moves
// backwards: staging an older version still creates its folder, but
// latest.json keeps the higher version (reported as latestKept).
//
// Contract: test/updateContract.test.mjs.
// CLI: node scripts/release-stage.mjs [--app-dir D] [--version V] [--notes "..."]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compareVersions } from './update-apply.mjs';

const engineDir = path.dirname(fileURLToPath(import.meta.url));
const defaultAppDir = path.resolve(engineDir, '..');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export async function stageRelease({ appDir = defaultAppDir, version, notes = '' }) {
  if (!version) throw new Error('version is required');
  const releaseDir = path.join(appDir, 'release');
  const distReleaseDir = path.join(appDir, 'dist-release');
  if (!fs.existsSync(releaseDir)) throw new Error(`release/ not found under ${appDir} — run npm run dist first`);

  const vdir = path.join(distReleaseDir, String(version));
  await fs.promises.mkdir(vdir, { recursive: true });
  await fs.promises.mkdir(distReleaseDir, { recursive: true });

  // artifacts whose names carry this version (setup, portable, blockmaps)
  const artifacts = [];
  const sums = [];
  let installer = null;
  for (const name of await fs.promises.readdir(releaseDir)) {
    if (!name.includes(String(version))) continue;
    if (!/\.(exe|blockmap|txt|yml)$/i.test(name)) continue;
    const from = path.join(releaseDir, name);
    if (!fs.statSync(from).isFile()) continue;
    const buf = await fs.promises.readFile(from);
    await fs.promises.writeFile(path.join(vdir, name), buf);
    artifacts.push(name);
    sums.push(`${sha256(buf)}  ${name}`);
    if (/setup/i.test(name) && /\.exe$/i.test(name)) installer = name;
  }
  if (!installer) installer = artifacts.find((n) => /\.exe$/i.test(n)) || null;

  // the swap source: a full unpacked build of exactly this version
  const unpacked = path.join(releaseDir, 'win-unpacked');
  if (fs.existsSync(unpacked)) {
    await fs.promises.cp(unpacked, path.join(vdir, 'win-unpacked'), { recursive: true, force: true });
  }

  const builtAt = new Date().toISOString();
  await fs.promises.writeFile(
    path.join(vdir, 'RELEASE-NOTES.md'),
    `# DAEDALUS Studio ${version}\n\n${notes || '- No notes recorded.'}\n`
  );
  await fs.promises.writeFile(path.join(vdir, 'SHA256SUMS.txt'), sums.join('\n') + (sums.length ? '\n' : ''));

  const incoming = {
    version: String(version),
    builtAt,
    source: path.join(String(version), 'win-unpacked'),
    installer,
    sha256: Object.fromEntries(
      artifacts.map((name, i) => {
        const [hash] = sums[i].split('  ');
        return [name, hash];
      })
    ),
    notes: notes || '',
  };

  const latestPath = path.join(distReleaseDir, 'latest.json');
  let prev = null;
  try {
    prev = JSON.parse(await fs.promises.readFile(latestPath, 'utf8'));
  } catch { /* first ledger */ }

  if (prev?.version && compareVersions(prev.version, String(version)) > 0) {
    // ledger never moves backwards
    return { version: String(version), latestKept: prev.version, distReleaseDir, latest: prev };
  }
  await fs.promises.writeFile(latestPath, JSON.stringify(incoming, null, 2) + '\n');
  return { version: String(version), distReleaseDir, latest: incoming };
}

function flag(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}
async function main() {
  const argv = process.argv.slice(2);
  try {
    const appDir = flag(argv, '--app-dir') || defaultAppDir;
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
    const version = flag(argv, '--version') || pkg.version;
    const notes = flag(argv, '--notes') || '';
    const out = await stageRelease({ appDir, version, notes });
    process.stdout.write(JSON.stringify({ ok: true, ...out }) + '\n');
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, error: String(err?.message || err) }) + '\n');
    process.exitCode = 1;
  }
}

const invokedDirectly = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (invokedDirectly) await main();
