// memoryHierarchy — four layers, each with a different write path:
//   working   → in-session state (auto-cleared)
//   episodic  → what happened (runs + tool_results, append-only)
//   semantic  → what is true (facts: subject-predicate-object)
//   procedural→ how to act (lessons + skill stats)
// Promotion: repeated episodes → semantic facts; repeated lessons gain weight.
'use strict';
import { dbOp, type LessonRow } from './dbClient';

export interface WorkingMemory {
  task: string;
  grantedFolders: string[];
  keyFacts: string[];       // extracted during the session
  turnCount: number;
}

const working: WorkingMemory = { task: '', grantedFolders: [], keyFacts: [], turnCount: 0 };

export function workingMemory(): WorkingMemory { return working; }
export function resetWorking(task: string): void { working.task = task; working.turnCount = 0; working.keyFacts = []; }

export function noteFact(text: string): void {
  const t = text.trim().slice(0, 300);
  if (t && !working.keyFacts.includes(t)) working.keyFacts.push(t);
  if (working.keyFacts.length > 20) working.keyFacts.shift();
}

/** Persist a semantic fact (deduplicated by the UNIQUE constraint). */
export async function rememberFact(subject: string, predicate: string, object_: string): Promise<void> {
  await dbOp('fact/add', { subject: subject.slice(0, 200), predicate, object: object_.slice(0, 500) }).catch(() => undefined);
}

/** Persist/raise a procedural lesson. Weight caps at 3.0 (db side).
 *  Returns TRUE only when the row really landed — callers must not claim a
 *  lesson they could not persist (a fresh install has no DB yet). */
export async function learn(rule: string, source: 'feedback' | 'self' | 'user' = 'feedback'): Promise<boolean> {
  try {
    await dbOp('lesson/upsert', { rule: rule.trim(), source });
    return true;
  } catch {
    return false;
  }
}

export async function recallLessons(limit = 25): Promise<LessonRow[]> {
  try { return await dbOp<LessonRow[]>('lesson/list', { limit }); } catch { return []; }
}

/** Compile the memory block injected into the prompt (procedural + semantic). */
export async function compileMemoryBlock(): Promise<string> {
  const lessons = await recallLessons(12);
  if (!lessons.length) return '';
  const lines = lessons.map((l) => `- [w${l.weight.toFixed(1)}] ${l.rule}`);
  return `قوانین آموخته‌شده (از تجربه — رعایت کن):\n${lines.join('\n')}`;
}
