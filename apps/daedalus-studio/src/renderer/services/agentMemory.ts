// agentMemory — remembers past designs (per seed) so the Architect Agent can
// rank, recall and reuse them. Persisted through the real settings IPC; in the
// browser preview it degrades to in-memory only, honestly.
'use strict';

export interface MemoryEntry {
  prompt: string;
  seed: number;
  variant: string;
  facade: string;
  overall: number;
  envelope: { w: number; d: number };
  floors: number;
  netM2: number;
  at: string;
}

let cache: MemoryEntry[] = [];
let loaded = false;

const MAX = 60;

export async function loadMemory(): Promise<MemoryEntry[]> {
  if (loaded) return cache;
  try {
    const raw = await window.electronAPI.getSettings();
    const hist = raw.designMemory as MemoryEntry[] | undefined;
    if (Array.isArray(hist)) cache = hist.filter(e => e && typeof e.prompt === 'string' && typeof e.overall === 'number');
  } catch { /* browser preview: memory stays in-memory */ }
  loaded = true;
  return cache;
}

export async function rememberDesign(e: MemoryEntry): Promise<void> {
  cache = [e, ...cache.filter(x => !(x.prompt === e.prompt && x.seed === e.seed))].slice(0, MAX);
  loaded = true;
  try {
    const raw = await window.electronAPI.getSettings();
    await window.electronAPI.saveSettings({ ...raw, designMemory: cache });
  } catch { /* in-memory only */ }
}

export function recallDesigns(limit = 5): MemoryEntry[] {
  return [...cache].sort((a, b) => b.overall - a.overall).slice(0, limit);
}

export function bestForPrompt(prompt: string): MemoryEntry | null {
  const hits = cache.filter(x => x.prompt === prompt);
  if (!hits.length) return null;
  return hits.reduce((a, b) => (b.overall > a.overall ? b : a));
}
