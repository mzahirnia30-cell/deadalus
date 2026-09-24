// tokenBudget — context is finite; every section of the prompt gets an
// explicit budget and overflows are trimmed in a declared order (lowest
// priority first). Estimates ~4 chars/token (works well for fa/en mixes).
'use strict';

export interface BudgetSection {
  key: string;
  text: string;
  /** trim order: 1 = dropped first */
  priority: number;
  minTokens?: number;
}

const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil((text || '').length / CHARS_PER_TOKEN);
}

export interface AssembledContext {
  sections: Array<{ key: string; tokens: number; truncated: boolean }>;
  text: string;
  totalTokens: number;
  budget: number;
}

/** Fit sections into `budgetTokens`, trimming lowest-priority sections first. */
export function assembleWithinBudget(sections: BudgetSection[], budgetTokens: number): AssembledContext {
  const total = sections.reduce((s, x) => s + estimateTokens(x.text), 0);
  const parts: Array<{ key: string; tokens: number; truncated: boolean; body: string }> = sections.map((s) => ({
    key: s.key, tokens: estimateTokens(s.text), truncated: false, body: s.text,
  }));

  if (total > budgetTokens) {
    // Trim lowest-priority sections first (priority 1 = dropped first, 9 =
    // protected). Re-measure after every trim: the truncation marker itself
    // costs tokens, so `over` must be recomputed from actual sizes.
    const order = [...sections].sort((a, b) => a.priority - b.priority).map((s) => s.key);
    const MARKER = '\n…[بریده شد برای بودجه]';
    const overOf = () => parts.reduce((s, p) => s + p.tokens, 0) - budgetTokens;
    for (const key of order) {
      const over = overOf();
      if (over <= 0) break;
      const min = sections.find((s) => s.key === key)?.minTokens ?? 0;
      const p = parts.find((x) => x.key === key)!;
      const markerTokens = estimateTokens(MARKER);
      const cut = Math.max(0, p.tokens - min - markerTokens);
      if (cut <= 0) continue;
      // Remove the overflow PLUS the tokens the marker itself will add back,
      // so the post-trim size actually lands at/below the budget.
      const remove = Math.min(cut, over + markerTokens);
      const keepChars = Math.max(0, (p.tokens - remove) * CHARS_PER_TOKEN);
      p.body = p.body.slice(0, keepChars) + (keepChars < p.body.length ? MARKER : '');
      p.tokens = estimateTokens(p.body);
      p.truncated = true;
    }
  }
  const kept = parts.filter((p) => p.body.trim().length > 0);
  return {
    sections: kept.map(({ key, tokens, truncated }) => ({ key, tokens, truncated })),
    text: kept.map((p) => p.body).join('\n'),
    totalTokens: kept.reduce((s, p) => s + p.tokens, 0),
    budget: budgetTokens,
  };
}
