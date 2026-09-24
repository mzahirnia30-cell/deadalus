// memories — persistent user memories for chat ("remember that …").
// Stored in settings.memories as {id, text, at, source}. Degrades to in-memory
// in the browser preview. Pure functions (parse/inject) are unit-testable.
'use strict';

export interface MemoryItem {
  id: string;
  text: string;
  at: string;
  source: 'user' | 'agent';
}

const MAX_MEMORIES = 100;
const MAX_LEN = 500;

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(): string {
  return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function normalizeText(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
}

export async function loadMemories(): Promise<MemoryItem[]> {
  try {
    const raw = await getSettingsSafe();
    return sanitizeMemories(raw);
  } catch {
    return inMemoryMemories.slice();
  }
}

let inMemoryMemories: MemoryItem[] = [];

export async function saveMemories(items: MemoryItem[]): Promise<void> {
  inMemoryMemories = items.slice();
  try {
    const raw = await getSettingsSafe();
    await window.electronAPI.saveSettings({ ...raw, memories: items });
  } catch { /* in-memory only */ }
}

// Bridge accessor: the global Window declaration (renderer/types/electron.d.ts)
// types electronAPI for the app; standalone test compilation skips lib.dom and
// reaches this fallback instead.
function getSettingsSafe(): Promise<Record<string, unknown>> {
  const api: unknown = (window as unknown as { electronAPI?: unknown }).electronAPI;
  if (api && typeof (api as { getSettings?: unknown }).getSettings === 'function') {
    return (api as { getSettings: () => Promise<Record<string, unknown>> }).getSettings();
  }
  return Promise.reject(new Error('no bridge'));
}

export function sanitizeMemories(value: unknown): MemoryItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .map((e): MemoryItem => ({
      id: typeof e.id === 'string' && e.id ? e.id : makeId(),
      text: typeof e.text === 'string' ? normalizeText(e.text) : '',
      at: typeof e.at === 'string' ? e.at : nowIso(),
      source: e.source === 'agent' ? ('agent' as const) : ('user' as const),
    }))
    .filter((e) => e.text.length > 0)
    .slice(0, MAX_MEMORIES);
}

export async function addMemory(text: string, source: MemoryItem['source'] = 'user'): Promise<MemoryItem[]> {
  const t = normalizeText(text);
  if (!t) return loadMemories();
  const list = await loadMemories();
  const dedupKey = t.toLowerCase();
  if (list.some((m) => m.text.toLowerCase() === dedupKey)) return list; // dedupe
  const next = [{ id: makeId(), text: t, at: nowIso(), source }, ...list].slice(0, MAX_MEMORIES);
  await saveMemories(next);
  return next;
}

export async function updateMemory(id: string, text: string): Promise<MemoryItem[]> {
  const t = normalizeText(text);
  const list = await loadMemories();
  const next = list.map((m) => (m.id === id ? { ...m, text: t || m.text } : m));
  await saveMemories(next);
  return next;
}

export async function deleteMemory(id: string): Promise<MemoryItem[]> {
  const list = await loadMemories();
  const next = list.filter((m) => m.id !== id);
  await saveMemories(next);
  return next;
}

/** Newest-first memories, capped, formatted for injection into a system prompt. */
export function injectMemories(items: MemoryItem[], max = 10): string {
  const usable = items
    .filter((m) => m.text)
    .slice(0, max);
  if (!usable.length) return '';
  return usable.map((m) => '- ' + m.text).join('\n');
}
