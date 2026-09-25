// skillHub.ts — the Hugging Face library client (v1.12): search skills on the
// Hub, install SKILL.md repos into the local catalog, pull datasets with honest
// size caps. NO electron import — plain fetch + fs, so the whole contract is
// unit-testable with a fake fetch (test/skillHub.test.mjs).
//
// Truth rules (.agents/skills/hub-skill-library/SKILL.md):
//   - a repo without SKILL.md is NOT a skill and is refused BY NAME;
//   - gated (401/403) says "gated", never "empty";
//   - oversize files are SKIPPED WITH THEIR SIZE, never silently truncated;
//   - hasSkill is undefined when the tree check failed (≠ false).
'use strict';
import * as fs from 'fs';
import * as path from 'path';

export type HubKind = 'model' | 'dataset';

export interface HubHit {
  repo: string;
  kind: HubKind;
  downloads?: number;
  lastModified?: string;
  /** true/false from a real tree fetch; undefined = check failed (reported, not guessed). */
  hasSkill?: boolean;
}

export interface InstallSkip { path: string; reason: string }
export interface InstallResult {
  ok: boolean;
  dir?: string;
  written?: string[];
  skipped?: InstallSkip[];
  error?: string;
  hint?: string;
  totalBytes?: number;
}

export const HF_API = 'https://huggingface.co/api';
export const SKILL_FILE_MAX = 2 * 1024 * 1024;      // 2 MB per sidecar file
export const SKILL_TOTAL_MAX = 20 * 1024 * 1024;     // 20 MB whole payload
export const SKILL_COUNT_MAX = 30;
export const DATA_FILE_MAX = 64 * 1024 * 1024;       // 64 MB per data file
export const DATA_TOTAL_MAX = 256 * 1024 * 1024;     // 256 MB whole dataset pull
const DATA_EXT = /\.(jsonl|json|csv|parquet|md|txt|arrow)$/i;
const SKILL_TEXT_EXT = /\.(md|py|json|ya?ml|txt|sh|ps1|toml)$/i;

export interface FetchLike {
  (url: string): Promise<{
    ok: boolean;
    status?: number;
    json: () => Promise<unknown>;
    text: () => Promise<string>;
    arrayBuffer?: () => Promise<ArrayBuffer>;
    /** Binary-safe read for parquet/arrow/zip payloads. Optional for old fakes. */
    bytes?: () => Promise<Uint8Array>;
  }>;
}
const defaultFetch: FetchLike = (url) => fetch(url);

/** Hub ids only: org/repo — no traversal, no URLs, no absolute paths. */
export function isValidRepo(repo: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(repo);
}

export function searchUrl(q: string, kind: HubKind): string {
  return `${HF_API}/${kind === 'model' ? 'models' : 'datasets'}?search=${encodeURIComponent(q)}&limit=20`;
}

export function treeUrl(repo: string, kind: HubKind): string {
  return `${HF_API}/${kind === 'model' ? 'models' : 'datasets'}/${repo}/tree/main?recursive=true`;
}

export function rawUrl(repo: string, kind: HubKind, file: string): string {
  const prefix = kind === 'model' ? '' : 'datasets/';
  return `https://huggingface.co/${prefix}${repo}/resolve/main/${file.replace(/^\/+/, '')}`;
}

/** Binary-safe body read: parquet/arrow/zip bytes survive; text fakes still work. */
async function readBodyBytes(res: {
  arrayBuffer?: () => Promise<ArrayBuffer>;
  bytes?: () => Promise<Uint8Array>;
  text: () => Promise<string>;
}): Promise<Buffer> {
  if (typeof res.bytes === 'function') {
    const b = await res.bytes();
    return Buffer.from(b);
  }
  if (typeof res.arrayBuffer === 'function') {
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  }
  return Buffer.from(await res.text(), 'utf8');
}


interface TreeEntry { path?: unknown; size?: unknown; type?: unknown }

/**
 * Install a SKILL.md-bearing repo into destDir. Refusals are specific:
 * bad id / gated / no SKILL.md / network — each its own message, never generic.
 */
export async function installSkill(
  repo: string, kind: HubKind, destDir: string,
  fetchImpl: FetchLike = defaultFetch,
): Promise<InstallResult> {
  if (!isValidRepo(repo)) return { ok: false, error: `invalid repo id: ${repo} (expected org/name)` };
  const tree = await listTree(repo, kind, fetchImpl);
  if (tree.gated) return { ok: false, error: 'repo is gated — sign in on huggingface.co (HF token) and retry', hint: 'huggingface-cli login' };
  if (tree.error) return { ok: false, error: `tree fetch failed: ${tree.error}` };
  const skillFile = tree.files.find((f) => /(^|\/)SKILL\.md$/i.test(f.path));
  if (!skillFile) return { ok: false, error: `${repo} has no SKILL.md — not a skill repo (refused by name, not guessed)` };

  const skillDir = path.dirname(skillFile.path);
  const relOf = (f: string) => (skillDir === '.' ? f : f.slice(skillDir.length + 1));
  const candidates = tree.files.filter((f) => {
    const rel = relOf(f.path);
    if (rel.includes('/')) return false; // payload = flat files next to SKILL.md
    if (f.path === skillFile.path) return true;
    return SKILL_TEXT_EXT.test(rel) && f.size > 0;
  });

  const safeName = repo.split('/')[1].replace(/[^\w.-]/g, '-');
  const target = path.join(destDir, safeName);
  fs.mkdirSync(target, { recursive: true });
  const written: string[] = [];
  const skipped: InstallSkip[] = [];
  let total = 0;
  let counted = 0;

  for (const f of candidates) {
    const rel = relOf(f.path);
    if (counted >= SKILL_COUNT_MAX) { skipped.push({ path: f.path, reason: `file count cap (${SKILL_COUNT_MAX})` }); continue; }
    if (f.path !== skillFile.path && f.size > SKILL_FILE_MAX) { skipped.push({ path: f.path, reason: `over ${Math.round(SKILL_FILE_MAX / 1048576)} MB (${f.size} B)` }); continue; }
    if (total + f.size > SKILL_TOTAL_MAX) { skipped.push({ path: f.path, reason: `would exceed ${Math.round(SKILL_TOTAL_MAX / 1048576)} MB total` }); continue; }
    try {
      const res = await fetchImpl(rawUrl(repo, kind, f.path));
      if (!res.ok) { skipped.push({ path: f.path, reason: `HTTP ${res.status}` }); continue; }
      const buf = await readBodyBytes(res);
      fs.writeFileSync(path.join(target, rel), buf);
      written.push(rel);
      total += buf.length;
      counted += 1;
    } catch (err) {
      skipped.push({ path: f.path, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  if (!written.some((w) => /(^|\/)SKILL\.md$/i.test(w))) {
    return { ok: false, error: 'SKILL.md download failed', skipped, dir: target };
  }
  return { ok: true, dir: target, written, skipped, totalBytes: total, ...(skipped.length ? { hint: `${skipped.length} file(s) skipped — see reasons` } : {}) };
}

/**
 * Pull a dataset's data files into destDir with honest caps. Oversize files are
 * skipped WITH the exact `huggingface-cli download` command for manual fetch.
 */
export async function pullDataset(
  repo: string, destDir: string, fetchImpl: FetchLike = defaultFetch,
): Promise<InstallResult> {
  if (!isValidRepo(repo)) return { ok: false, error: `invalid repo id: ${repo} (expected org/name)` };
  const tree = await listTree(repo, 'dataset', fetchImpl);
  if (tree.gated) return { ok: false, error: 'dataset is gated — authentication required', hint: 'huggingface-cli login' };
  if (tree.error) return { ok: false, error: `tree fetch failed: ${tree.error}` };
  const dataFiles = tree.files.filter((f) => DATA_EXT.test(f.path));
  if (!dataFiles.length) return { ok: false, error: `${repo} lists no data files (.jsonl/.json/.csv/.parquet/.md)` };

  const [org, name] = repo.split('/');
  const target = path.join(destDir, org, name);
  fs.mkdirSync(target, { recursive: true });
  const written: string[] = [];
  const skipped: InstallSkip[] = [];
  let totalBytes = 0;

  for (const f of dataFiles) {
    const rel = String(f.path).replace(/^\/+/, '').replace(/\.\.(\/|\\)/g, '');
    if (!rel || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || path.isAbsolute(rel)) {
      skipped.push({ path: f.path, reason: 'unsafe path refused' });
      continue;
    }
    if (f.size > DATA_FILE_MAX) {
      skipped.push({ path: f.path, reason: `${(f.size / 1048576).toFixed(1)} MB > cap — manual: huggingface-cli download ${repo} --repo-type dataset --include "${f.path}"` });
      continue;
    }
    if (totalBytes + f.size > DATA_TOTAL_MAX) {
      skipped.push({ path: f.path, reason: `would exceed ${Math.round(DATA_TOTAL_MAX / 1048576)} MB total` });
      continue;
    }
    try {
      const res = await fetchImpl(rawUrl(repo, 'dataset', f.path));
      if (!res.ok) { skipped.push({ path: f.path, reason: `HTTP ${res.status}` }); continue; }
      // Binary-safe: parquet/arrow are NOT text. Prefer arrayBuffer when present
      // (hub-skill-library: binary + size caps); fall back to text bytes otherwise.
      let bytes: Buffer;
      if (typeof res.arrayBuffer === 'function') {
        bytes = Buffer.from(await res.arrayBuffer());
      } else {
        bytes = Buffer.from(await res.text(), 'utf8');
      }
      if (bytes.length > DATA_FILE_MAX) {
        skipped.push({ path: f.path, reason: `${(bytes.length / 1048576).toFixed(1)} MB actual > cap — manual: huggingface-cli download ${repo} --repo-type dataset --include "${f.path}"` });
        continue;
      }
      if (totalBytes + bytes.length > DATA_TOTAL_MAX) {
        skipped.push({ path: f.path, reason: `would exceed ${Math.round(DATA_TOTAL_MAX / 1048576)} MB total` });
        continue;
      }
      const dest = path.join(target, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes);
      written.push(rel);
      totalBytes += bytes.length;
    } catch (err) {
      skipped.push({ path: f.path, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  if (!written.length) return { ok: false, error: 'every data file was skipped — caps kept them out, nothing downloaded silently', skipped };
  // Caps binary pipeline — never utf8/text() for data files (v1.12 fix).
  return { ok: true, dir: target, written, skipped, totalBytes };
}

/**
 * Search models + datasets, then check top hits for a REAL SKILL.md.
 * A failed tree check leaves hasSkill undefined — "unknown", never a false.
 */
export async function searchHub(query: string, fetchImpl: FetchLike = defaultFetch): Promise<{ hits: HubHit[]; error?: string }> {
  const q = String(query || '').trim();
  if (!q) return { hits: [], error: 'empty query' };
  const hits: HubHit[] = [];
  let lastError: string | undefined;
  for (const kind of ['model', 'dataset'] as const) {
    try {
      const res = await fetchImpl(searchUrl(q, kind));
      if (!res.ok) { lastError = `${kind} search: HTTP ${res.status}`; continue; }
      const body = (await res.json()) as Array<{ id?: unknown; downloads?: unknown; lastModified?: unknown }>;
      if (!Array.isArray(body)) { lastError = `${kind} search: unexpected shape`; continue; }
      for (const row of body.slice(0, 10)) {
        if (!row || typeof row.id !== 'string' || !isValidRepo(row.id)) continue;
        hits.push({
          repo: row.id,
          kind,
          downloads: typeof row.downloads === 'number' ? row.downloads : undefined,
          lastModified: typeof row.lastModified === 'string' ? row.lastModified : undefined,
        });
      }
    } catch (err) {
      lastError = `${kind} search failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  for (const hit of hits.slice(0, 8)) { // bounded fan-out: hasSkill from a real tree fetch
    try {
      const tree = await listTree(hit.repo, hit.kind, fetchImpl);
      hit.hasSkill = !tree.error && tree.files.some((f) => /(^|\/)SKILL\.md$/i.test(f.path));
    } catch { hit.hasSkill = undefined; }
  }
  return hits.length ? { hits } : { hits, error: lastError || 'no results' };
}


export async function listTree(
  repo: string, kind: HubKind, fetchImpl: FetchLike = defaultFetch,
): Promise<{ files: Array<{ path: string; size: number }>; error?: string; gated?: boolean }> {
  try {
    const res = await fetchImpl(treeUrl(repo, kind));
    if (res.status === 401 || res.status === 403) return { files: [], gated: true, error: 'gated: authentication required' };
    if (!res.ok) return { files: [], error: `HTTP ${res.status}` };
    const body = (await res.json()) as TreeEntry[];
    if (!Array.isArray(body)) return { files: [], error: 'unexpected tree shape' };
    const files = body
      .filter((e) => e && typeof e.path === 'string' && e.type !== 'directory')
      .map((e) => ({ path: String(e.path), size: typeof e.size === 'number' ? e.size : 0 }));
    return { files };
  } catch (err) {
    return { files: [], error: err instanceof Error ? err.message : String(err) };
  }
}
