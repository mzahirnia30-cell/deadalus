// knowledgeGraph — a small durable graph in SQLite (facts are also edges'
// endpoints). The agent links entities it encounters (projects, tools,
// rooms, architects) and can pull a neighborhood for grounded answers.
'use strict';
import { dbOp } from './dbClient';

export interface Neighbor { node: string; relation: string; weight: number }

export async function link(from: string, to: string, relation: string, weight = 1): Promise<void> {
  if (!from || !to || from === to) return;
  await dbOp('edge/add', { from: from.slice(0, 200), to: to.slice(0, 200), relation, weight }).catch(() => undefined);
}

export async function neighbors(node: string): Promise<Neighbor[]> {
  try { return await dbOp<Neighbor[]>('edge/neighbors', { node: node.slice(0, 200) }); } catch { return []; }
}

/** Record that a tool was used on an entity — later powers suggestions. */
export async function recordToolUse(tool: string, entity: string): Promise<void> {
  await link(`tool:${tool}`, `entity:${entity}`, 'used_on');
}

/** Grounded context: 2-line summary of what the graph knows about `entity`. */
export async function graphContext(entity: string): Promise<string> {
  const ns = await neighbors(entity);
  if (!ns.length) return '';
  const top = ns.slice(0, 6).map((n) => `— ${n.node} (${n.relation})`).join('\n');
  return `گراف دانش دربارهٔ «${entity}»:\n${top}`;
}
