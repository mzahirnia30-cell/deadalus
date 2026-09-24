// promptCompiler — prompts are compiled, not concatenated ad hoc.
// Every fragment is versioned and budgeted; the output is reproducible for
// the same inputs (a debugging requirement — and an honesty one: we can show
// exactly what the model saw).
'use strict';
import { assembleWithinBudget, estimateTokens, type BudgetSection } from './tokenBudget';

export const PROMPT_VERSION = 4;

export interface PromptFragments {
  identity: string;        // who the agent is (fixed)
  standards: string;       // architectural + honesty standards
  skillsBlock: string;     // available skills catalog
  lessonsBlock: string;    // learned rules (weighted)
  memoryBlock: string;     // hierarchical memory recall
  selfStateBlock: string;  // actual/ideal/ought snapshot from the DB
  mcpCatalog: string;      // live MCP tool catalog
  toolCatalog: string;     // built-in tools
  folderContext: string;   // granted workspace files
  task: string;            // the user's current ask
}

/** Compile fragments → final system prompt within `budgetTokens`. */
export function compilePrompt(f: PromptFragments, budgetTokens = 12000): { text: string; sections: Array<{ key: string; tokens: number; truncated: boolean }>; version: number } {
  const sections: BudgetSection[] = [
    { key: 'identity', text: f.identity, priority: 9, minTokens: 100 },
    { key: 'task', text: f.task, priority: 8, minTokens: 50 },
    { key: 'standards', text: f.standards, priority: 7, minTokens: 80 },
    { key: 'ought', text: f.selfStateBlock, priority: 6, minTokens: 40 },
    { key: 'tools', text: f.toolCatalog, priority: 5, minTokens: 120 },
    { key: 'mcp', text: f.mcpCatalog, priority: 5, minTokens: 80 },
    { key: 'lessons', text: f.lessonsBlock, priority: 4, minTokens: 40 },
    { key: 'skills', text: f.skillsBlock, priority: 3, minTokens: 40 },
    { key: 'memory', text: f.memoryBlock, priority: 3, minTokens: 30 },
    { key: 'folder', text: f.folderContext, priority: 2, minTokens: 30 },
  ];
  const assembled = assembleWithinBudget(sections, budgetTokens);
  return { text: assembled.text, sections: assembled.sections, version: PROMPT_VERSION };
}

/** Human-readable diff of what the budget cut — surfaced in the Run tab. */
export function budgetReport(sections: Array<{ key: string; tokens: number; truncated: boolean }>): string {
  return sections.map((s) => `${s.key}: ${s.tokens}t${s.truncated ? ' (بریده)' : ''}`).join(' · ');
}

export { estimateTokens };
