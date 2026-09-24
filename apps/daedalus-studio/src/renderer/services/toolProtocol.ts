// toolProtocol — pure parsing of the chat tool-call protocol (no imports, no
// DOM, no Electron): unit-testable in isolation. agentLoop re-exports these.
'use strict';

export interface ParsedTurn {
  before: string; // answer text before the tool call (trimmed)
  call: { name: string; args: Record<string, unknown> } | null;
  after: string; // text after the tool block (kept for honesty; usually empty)
}

const TOOL_BLOCK_RE = /```tool\s*([\s\S]*?)```/i;

function parseToolArgs(raw: string): { name: string; args: Record<string, unknown> } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    // Tolerate a trailing comma by retrying a cleaned variant.
    try {
      obj = JSON.parse(trimmed.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!name) return null;
  const args = (rec.args && typeof rec.args === 'object' ? rec.args : {}) as Record<string, unknown>;
  return { name, args };
}

/** Split one assistant turn into pre-text, a tool call (if any), and post-text. */
export function parseAssistantTurn(text: string): ParsedTurn {
  const match = TOOL_BLOCK_RE.exec(text || '');
  if (!match) return { before: (text || '').trim(), call: null, after: '' };
  const call = parseToolArgs(match[1]);
  if (!call) {
    // Malformed block: keep the text honest, no fake tool execution.
    return { before: (text || '').trim(), call: null, after: '' };
  }
  const before = text.slice(0, match.index).trim();
  const after = text.slice(match.index + match[0].length).trim();
  return { before, call, after };
}

/** Strip any tool blocks from a final answer (they are shown as steps instead). */
export function stripToolBlocks(text: string): string {
  return (text || '')
    .replace(/```tool[\s\S]*?```/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
