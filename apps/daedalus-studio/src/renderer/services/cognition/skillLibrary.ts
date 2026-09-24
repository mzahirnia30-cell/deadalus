// skillLibrary — the long-term skill library. Skills come from disk
// (listSkills IPC → .agents/skills/*/SKILL.md); the library ranks them by
// recorded win-rate so the most reliable skill guidance gets the prompt
// budget first.
'use strict';
import { dbOp } from './dbClient';

export interface SkillEntry { name: string; description?: string; uses?: number; wins?: number }

let catalog: SkillEntry[] = [];

export async function refreshCatalog(): Promise<SkillEntry[]> {
  try {
    const raw = await window.electronAPI.listSkills();
    catalog = (raw || []).map((s: { name: string; description?: string }) => ({ name: s.name, description: s.description }));
  } catch { catalog = []; }
  return catalog;
}

export function getCatalog(): SkillEntry[] { return catalog; }

interface SkillStatRow { skill: string; uses: number; wins: number; losses: number }

export async function rankedSkills(limit = 10): Promise<SkillEntry[]> {
  let stats: SkillStatRow[] = [];
  try { stats = await dbOp<SkillStatRow[]>('skill/list'); } catch { /* fresh db */ }
  const rank = new Map(stats.map((s) => [s.skill, s.uses ? s.wins / s.uses : 0.5]));
  const inCatalog = new Set(catalog.map((c) => c.name));
  // tools recorded via skill/record but not on disk still inform ranking
  const merged: SkillEntry[] = [
    ...catalog,
    ...stats
      .filter((s) => !inCatalog.has(s.skill) && s.uses >= 2)
      .map((s) => ({ name: s.skill, description: `ابزار تمرین‌شده (${s.wins}/${s.uses} موفق)` })),
  ];
  return merged
    .sort((a, b) => (rank.get(b.name) ?? 0.5) - (rank.get(a.name) ?? 0.5))
    .slice(0, limit);
}

/** Compile the skills block for the prompt compiler. */
export async function compileSkillsBlock(): Promise<string> {
  const top = await rankedSkills(8);
  if (!top.length) return '';
  return `مهارت‌های موجود (اولویت‌دار):\n${top.map((s) => `- ${s.name}${s.description ? `: ${s.description}` : ''}`).join('\n')}`;
}
