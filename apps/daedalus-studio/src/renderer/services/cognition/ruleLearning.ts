// ruleLearning — feedback → rule. When the user corrects the agent ("نه،
// …", "اشتباهه", "always X"), the correction becomes a weighted procedural
// rule persisted in the lessons table and injected into future prompts.
'use strict';
import { learn } from './memoryHierarchy';

// NOTE on boundaries (bug found by test/experienceLoop): JS `\b` is ASCII-based —
// it can never match next to Persian letters, so `/^نه\b/` was dead for the whole
// Persian branch ("نه، اشتباه بود" never became a rule). Explicit boundary sets
// (whitespace + Persian/ASCII punctuation) work for both scripts.
const EDGE = '[\\s،,.!؟?:؛\\-]';
const NEG = new RegExp(`^(نه|نچ|اشتباه(ه|است)?|غلط|دوباره نگو|no|nope|wrong|don'?t|stop)(?=${EDGE}|$)`, 'i');
const POS = /(همین|عالیه|درسته|خوب بود|good|perfect|exactly|that'?s it)/i;
const ALWAYS = new RegExp(`(^|${EDGE})(همیشه|هرگز|always|never)(?=${EDGE}|$)`, 'i');

export interface ExtractedRule { kind: 'correction' | 'reinforce' | 'none'; rule: string }

/** Pull a durable rule out of a user message, given the agent's last action. */
export function extractRule(userText: string, lastAction: string): ExtractedRule {
  const t = (userText || '').trim();
  if (!t) return { kind: 'none', rule: '' };
  if (NEG.test(t)) {
    const body = t.replace(NEG, '').replace(/^[\s،,:-]+/, '').slice(0, 200);
    const rule = body ? `اجتناب: ${body} (زمینه: ${lastAction.slice(0, 100)})` : `اجتناب از تکرار آخرین رفتار: ${lastAction.slice(0, 150)}`;
    return { kind: 'correction', rule };
  }
  if (POS.test(t) && lastAction) {
    return { kind: 'reinforce', rule: `تکرار این رفتار: ${lastAction.slice(0, 180)}` };
  }
  if (ALWAYS.test(t)) {
    return { kind: 'correction', rule: t.slice(0, 220) };
  }
  return { kind: 'none', rule: '' };
}

/** Learn from a user turn; returns the rule when one was captured AND stored. */
export async function learnFromFeedback(userText: string, lastAction: string): Promise<string | null> {
  const ex = extractRule(userText, lastAction);
  if (ex.kind === 'none') return null;
  if (!(await learn(ex.rule, 'user'))) return null; // never claim an unpersisted rule
  return ex.rule;
}
