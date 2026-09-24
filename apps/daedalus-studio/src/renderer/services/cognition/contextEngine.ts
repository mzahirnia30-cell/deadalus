// contextEngine — the assembly point. One call turns (route + recall +
// dedupe + budget) into the compiled prompt the LLM sees. Everything is
// inspectable: sections and their token counts are returned with the text.
'use strict';
import { route, type RouteDecision } from './agentRouter';
import { compilePrompt, budgetReport, type PromptFragments } from './promptCompiler';
import { dedupeList, isDuplicate, remember, contentHash } from './dedupe';
import { compileMemoryBlock } from './memoryHierarchy';
import { compileSkillsBlock } from './skillLibrary';
import { graphContext } from './knowledgeGraph';

export interface HistoryTurn { role: 'user' | 'assistant'; content: string }

export interface AssembledTurn {
  route: RouteDecision;
  systemPrompt: string;
  budgetReport: string;
  history: HistoryTurn[];    // deduped + windowed
  graph: string;             // graph context if any entity matched
  compileVersion: number;
}

export interface AssembleInput {
  task: string;
  history: HistoryTurn[];
  hasMcp: boolean;
  fragments: Omit<PromptFragments, 'task' | 'skillsBlock' | 'memoryBlock'>;
  windowTurns?: number;
  promptBudget?: number;
}

export async function assembleTurn(input: AssembleInput): Promise<AssembledTurn> {
  const decision = route(input.task, input.hasMcp);
  const [skillsBlock, memoryBlock] = await Promise.all([compileSkillsBlock(), compileMemoryBlock()]);
  // history: window + dedupe (assistant echoes of tool dumps collapse)
  const windowTurns = input.windowTurns ?? 12;
  const sliced = input.history.slice(-windowTurns);
  const seen = new Set<string>();
  const deduped: HistoryTurn[] = [];
  for (const t of sliced) {
    if (t.content && isDuplicate(t.content, seen)) continue;
    if (t.content) remember(t.content, seen);
    deduped.push(t);
  }
  const fragments: PromptFragments = {
    ...input.fragments,
    task: input.task,
    skillsBlock,
    memoryBlock,
  };
  const compiled = compilePrompt(fragments, input.promptBudget ?? 12000);
  const graph = await graphContext(input.task.slice(0, 60));
  return {
    route: decision,
    systemPrompt: compiled.text,
    budgetReport: budgetReport(compiled.sections),
    history: deduped,
    graph,
    compileVersion: compiled.version,
  };
}

export { contentHash };
