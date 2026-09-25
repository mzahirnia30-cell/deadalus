// Skill catalog — scans the repo's .agents/skills/*/SKILL.md frontmatter and
// exposes it to the renderer over IPC. In the packaged app (no repo on disk)
// this returns an empty list honestly rather than a fake catalog.
import { ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { installSkill, pullDataset, searchHub } from './skillHub';

export interface SkillInfo {
  name: string;
  description: string;
  path: string;
}

// Walk up from cwd looking for .agents/skills (handles running from apps/daedalus-studio).
// In the packaged app the catalog ships via extraResources (daedalus-skills-all).
function skillsRoot(): string | null {
  try {
    if (app.isPackaged && process.resourcesPath) {
      const bundled = path.join(process.resourcesPath, 'daedalus-skills-all');
      if (fs.existsSync(bundled)) return bundled;
    }
  } catch { // app unavailable (unit tests) — fall through to repo scan
  }
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, '.agents', 'skills');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

// Minimal frontmatter reader: --- delimited block, `key: value` lines.
// Values may be wrapped in >- style block scalars; we take the first line of text.
function parseFrontmatter(text: string): Record<string, string> {
  const fm: Record<string, string> = {};
  if (!text.startsWith('---')) return fm;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return fm;
  const block = text.slice(4, end);
  let currentKey = '';
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim() === '>-' || line.trim() === '>') continue;
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv && !rawLine.startsWith(' ') && !rawLine.startsWith('\t')) {
      currentKey = kv[1];
      const val = kv[2].trim().replace(/^['"]|['"]$/g, '');
      // Block-scalar markers open a multi-line value; empty the slot so the
      // indented continuation lines below fill it with real text.
      fm[currentKey] = val === '>' || val === '>-' ? '' : val;
    } else if (currentKey && rawLine.startsWith(' ')) {
      // continuation line of a block scalar — append first chunk only
      if (!fm[currentKey]) fm[currentKey] = rawLine.trim();
    }
  }
  return fm;
}

function readSkillInfo(skillDir: string): SkillInfo | null {
  const mdPath = path.join(skillDir, 'SKILL.md');
  try {
    if (!fs.existsSync(mdPath)) return null;
    const fm = parseFrontmatter(fs.readFileSync(mdPath, 'utf-8'));
    if (!fm.name) return null;
    return {
      name: fm.name,
      // Block-scalar descriptions are multi-line; keep it short for the menu.
      description: (fm.description || '').split('\n')[0].slice(0, 200),
      path: mdPath,
    };
  } catch {
    return null;
  }
}

export function listSkills(): SkillInfo[] {
  const root = skillsRoot();
  if (!root) return [];
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => readSkillInfo(path.join(root, d.name)))
      .filter((s): s is SkillInfo => s !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function registerSkillsHandlers(): void {
  ipcMain.handle('skills:list', () => listSkills());
  // Hub library (v1.12): Hugging Face search/install/pull. Repo ids are strict
  // org/name (skillHub.isValidRepo); installs land under
  // <userData>/daedalus/skills|datasets — never the repo checkout.
  ipcMain.handle('skills:hub-search', (_e, query: unknown) =>
    searchHub(String(query || '')));
  ipcMain.handle('skills:hub-install', (_e, repo: unknown, kind: unknown) => {
    const id = String(repo || '');
    const dir = subdirFor(kind === 'dataset' ? 'datasets' : 'skills');
    return installSkill(id, kind === 'dataset' ? 'dataset' : 'model', dir);
  });
  ipcMain.handle('skills:hub-data', (_e, repo: unknown) => {
    const id = String(repo || '');
    return pullDataset(id, subdirFor('datasets'));
  });
}

/** Library roots for Hub installs — controlled dirs under userData, never cwd. */
function subdirFor(which: 'skills' | 'datasets'): string {
  try {
    const base = path.join(app.getPath('userData'), 'daedalus', which);
    fs.mkdirSync(base, { recursive: true });
    return base;
  } catch {
    const fallback = path.join(process.cwd(), '.hub-' + which);
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}
