// agentRouter — the chat-side agent brain.
// Decides whether a chat message is a design request, and if so runs the
// REAL deterministic engine (revit-design-mcp) instead of guessing with an LLM.
// Honest boundary: detection is heuristic; anything not parseable falls through
// to the normal LLM/provider path.
'use strict';
import type { DesignResult } from '../components/agent/PromptRevitTool';

export interface DesignTurnData {
  prompt: string;
  seed: number;
  result: DesignResult;
}

// Signals that the text describes a building to design (not just any question).
const TYPE_WORDS = new RegExp('villa|house|office|school|hotel|clinic|hospital|mosque|mall|museum|library|tower|apartment|warehouse|factory|building|restaurant|cafe|gym|ویلا|ویلای|خانه|ساختمان|اداری|مدرسه|هتل|کلینیک|درمانگاه|بیمارستان|مسجد|پاساژ|مرکز خرید|موزه|کتابخانه|برج|آپارتمان|کارخانه|انبار|رستوران|کافه', 'i');

const ACTION_WORDS = /design|build|plan|generate|make|create|draw|model|طراحی|طرح|بساز|بسازید|بسازد|ایجاد|مدل|پلان|بکش/i;
const NUMBER_SIGNAL = /\d+\s*(m2|sqm|متر|طبقه|storey|floor|room|اتاق|خواب|کلاس|دفتر)/i;

export function detectDesignIntent(text: string): boolean {
  const t = text || '';
  if (t.length < 8 || t.length > 6000) return false;
  if (/\?$/.test(t.trim()) && /^(what|why|how|who|چیست|چرا|چطور|کیست)/i.test(t.trim())) return false;
  return TYPE_WORDS.test(t) && (ACTION_WORDS.test(t) || NUMBER_SIGNAL.test(t));
}

let seedCounter = 7;
export function nextSeed(): number {
  seedCounter = (seedCounter * 31 + 11) % 99991;
  return seedCounter;
}

// Run the real design engine through the MCP server. Returns null when the
// bridge/desktop app is unavailable — callers must fall back honestly.
export async function runDesignAgent(prompt: string, seed?: number): Promise<DesignTurnData | null> {
  if (!window.electronAPI || window.electronAPI.bridgeAvailable === false) return null;
  const s = seed != null ? seed : nextSeed();
  try {
    const res = await window.electronAPI.callMCP('revit-design-mcp', 'preview_design', { prompt, seed: s });
    const text = res?.text || '';
    if (!res?.ok && text.startsWith('ERROR')) return null;
    const parsed = JSON.parse(text) as DesignResult;
    if (!parsed?.concept) return null;
    return { prompt, seed: s, result: parsed };
  } catch {
    return null;
  }
}

// One-line deterministic verdict (no private chain-of-thought).
export function designVerdict(d: DesignTurnData): string {
  const c = d.result.concept;
  const net = c.perFloor.reduce((s, f) => s + f.rooms.reduce((a, r) => a + r.area, 0), 0);
  return [
    `کانسپت: ${c.variantName.fa} / ${c.facade.fa}`,
    `پلیت ${c.envelopeM.w}×${c.envelopeM.d} متر، ${c.floorsCount} طبقه، خالص ~${Math.round(net)} م²`,
    `امتیاز کل ${c.critique.scores.overall}/۱۰۰ (فشردگی ${c.critique.scores.compactness}٪، نورگیری ${c.critique.scores.daylight}٪، گردش ${c.critique.scores.circulation}٪)`,
  ].join(' — ');
}
