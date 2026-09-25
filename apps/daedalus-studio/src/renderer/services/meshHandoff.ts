// meshHandoff — the one-slot handoff between the MCP Mesh screen and the chat
// composer. The mesh writes the request it just proved works; the chat consumes
// it on mount so nothing is retyped and nothing is invented. A single slot is
// deliberate: a stale handoff must never fire twice.
'use strict';

let draft: string | null = null;

export function setChatDraft(text: string): void {
  draft = text;
}

export function peekChatDraft(): string | null {
  return draft;
}

/** Read the pending draft and clear it in the same step. */
export function consumeChatDraft(): string | null {
  const d = draft;
  draft = null;
  return d;
}
