// voiceRelay — the interaction space between voice and the main API (v1.12).
//
// The local model (LM Studio) FORMULATES the voice turn; the main API receives
// a message whose sender line says it comes from that local peer — so from the
// main API's point of view it is conversing with the local model, not with a
// raw transcript. Every downgrade is announced (never a silent direct send):
// disabled / no bridge / probe-dead / empty-answer each carry their own reason.
// Full contract: .agents/skills/voice-relay-bridge/SKILL.md
'use strict';
import { probeOfflineCopilot } from './offlineCopilot';
import type { LocalProbeShape } from '../types/electron';

export interface RelayResult {
  /** What should be sent to the main API (envelope+text when relayed, raw otherwise). */
  sent: string;
  relayed: boolean;
  /** The model id the probe ACTUALLY reported — never a settings guess. */
  localModel?: string;
  /** Why the relay did not relay (absent when relayed or disabled-by-user). */
  error?: string;
  hint?: string;
}

interface RelayBridge {
  localChat?: (baseUrl: string, messages: Array<{ role: string; content: string }>, opts?: { model?: string; maxTokens?: number }) =>
    Promise<{ ok: boolean; text?: string; model?: string; error?: string; hint?: string; ms: number }>;
}

function bridge(): RelayBridge | null {
  const api: unknown = typeof window !== 'undefined' ? (window as unknown as { electronAPI?: unknown }).electronAPI : undefined;
  if (api && typeof api === 'object') return api as RelayBridge;
  return null;
}

/** The system turn that makes the local brain a formulator, not a chatterbox. */
export const LOCAL_FORMULATOR = [
  'You are DAEDALUS-Local, the on-device co-pilot. The human spoke; you receive their raw transcript.',
  'Rewrite it as ONE clear message addressed to the upstream assistant: preserve intent and language (fa stays fa),',
  'drop filler and ASR stumbles, keep concrete nouns/numbers. Output ONLY the message text — no preamble, no signature,',
  'no markdown fences. If the transcript is empty or meaningless, output exactly: [EMPTY]',
].join(' ');

/** The sender line that puts the main API's interlocutor on record. */
export function envelope(model: string, text: string): string {
  return `[DAEDALUS-Local · ${model}]\n${text}`;
}

export interface RelaySettings { voiceRelay?: { enabled?: boolean } }

/**
 * The relay decision tree — pure enough to test with injected deps.
 * `deps` exists for tests; production calls pass nothing.
 */
export async function relayVoiceTurn(
  transcript: string,
  settings?: RelaySettings,
  deps?: {
    probe?: () => Promise<LocalProbeShape>;
    chat?: (baseUrl: string, messages: Array<{ role: string; content: string }>, opts?: { model?: string }) => Promise<{ ok: boolean; text?: string; error?: string; hint?: string }>;
  },
): Promise<RelayResult> {
  const raw = String(transcript || '').trim();
  if (!raw) return { sent: '', relayed: false, error: 'empty transcript' };
  // 1 — user switched it off: silent passthrough is the HONEST behavior here
  // (they asked for direct sends; announcing every message would be noise).
  if (!settings?.voiceRelay?.enabled) return { sent: raw, relayed: false };

  const api = bridge();
  const probe = deps?.probe ?? (() => probeOfflineCopilot({ force: true }));
  const chat = deps?.chat ?? ((baseUrl: string, messages: Array<{ role: string; content: string }>, opts?: { model?: string }) => {
    if (!api?.localChat) return Promise.reject(new Error('localChat bridge missing'));
    return api.localChat(baseUrl, messages, opts);
  });

  // 2 — is the local brain REALLY there?
  let probeResult: LocalProbeShape;
  try {
    probeResult = await probe();
  } catch (err) {
    return { sent: raw, relayed: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (!probeResult.ok || !probeResult.model) {
    return {
      sent: raw, relayed: false,
      error: probeResult.error || 'local model unreachable — direct send',
      ...(probeResult.hint ? { hint: probeResult.hint } : {}),
    };
  }

  // 3 — the formulation turn (bounded in main; a hang returns ok:false there).
  let answer: { ok: boolean; text?: string; error?: string; hint?: string };
  try {
    answer = await chat(probeResult.baseUrl, [
      { role: 'system', content: LOCAL_FORMULATOR },
      { role: 'user', content: raw },
    ], { model: probeResult.model });
  } catch (err) {
    return { sent: raw, relayed: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (!answer.ok || !answer.text || answer.text.trim() === '[EMPTY]') {
    return {
      sent: raw, relayed: false,
      error: answer.error || 'local model returned no usable text — direct send',
      ...(answer.hint ? { hint: answer.hint } : {}),
    };
  }

  return { sent: envelope(probeResult.model, answer.text.trim()), relayed: true, localModel: probeResult.model };
}
