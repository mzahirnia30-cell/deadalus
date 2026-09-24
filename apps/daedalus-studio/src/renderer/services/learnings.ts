// learnings — durable agent lessons ("training" that is honest, not fake).
// Each entry is one self-contained lesson the agent learned from a real
// correction or observation in a past conversation. Loaded into the system
// prompt of every future chat, so behavior improves over time. Stored in
// settings.learnings; degrades to in-memory in the browser preview.
'use strict';

export interface LearningItem {
  id: string;
  text: string;
  at: string;
  source: 'agent' | 'user';
}

const MAX_LEARNINGS = 80;
const MAX_LEN = 500;

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(): string {
  return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function normalizeText(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
}

// Same bridge fallback pattern as memories.ts (works in standalone tests).
function getSettingsSafe(): Promise<Record<string, unknown>> {
  const api: unknown = (window as unknown as { electronAPI?: unknown }).electronAPI;
  if (api && typeof (api as { getSettings?: unknown }).getSettings === 'function') {
    return (api as { getSettings: () => Promise<Record<string, unknown>> }).getSettings();
  }
  return Promise.reject(new Error('no bridge'));
}

let inMemory: LearningItem[] = [];

export function sanitizeLearnings(value: unknown): LearningItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .map((e): LearningItem => ({
      id: typeof e.id === 'string' && e.id ? e.id : makeId(),
      text: typeof e.text === 'string' ? normalizeText(e.text) : '',
      at: typeof e.at === 'string' ? e.at : nowIso(),
      source: e.source === 'user' ? ('user' as const) : ('agent' as const),
    }))
    .filter((e) => e.text.length > 0)
    .slice(0, MAX_LEARNINGS);
}

export async function loadLearnings(): Promise<LearningItem[]> {
  try {
    const raw = await getSettingsSafe();
    return sanitizeLearnings(raw.learnings);
  } catch {
    return inMemory.slice();
  }
}

export async function saveLearnings(items: LearningItem[]): Promise<void> {
  inMemory = items.slice();
  try {
    const raw = await getSettingsSafe();
    await window.electronAPI.saveSettings({ ...raw, learnings: items });
  } catch { /* in-memory only */ }
}

export async function addLearning(text: string, source: LearningItem['source'] = 'agent'): Promise<LearningItem[]> {
  const t = normalizeText(text);
  if (!t) return loadLearnings();
  const list = await loadLearnings();
  const key = t.toLowerCase();
  if (list.some((m) => m.text.toLowerCase() === key)) return list; // dedupe
  const next = [{ id: makeId(), text: t, at: nowIso(), source }, ...list].slice(0, MAX_LEARNINGS);
  await saveLearnings(next);
  return next;
}

export async function deleteLearning(id: string): Promise<LearningItem[]> {
  const list = await loadLearnings();
  const next = list.filter((m) => m.id !== id);
  await saveLearnings(next);
  return next;
}

/** Capped, prompt-ready block: newest lessons first. */
export function injectLearnings(items: LearningItem[], max = 8): string {
  const usable = items.filter((m) => m.text).slice(0, max);
  if (!usable.length) return '';
  return usable.map((m) => '- ' + m.text).join('\n');
}
