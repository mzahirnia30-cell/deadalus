// Pure provider-credential and model-list logic shared by the Electron main
// process (IPC handlers in ai.ts) and the renderer (Settings paste detection,
// provider-audit agent). No Electron or Node imports: runs anywhere and is
// unit-testable with plain vitest.
//
// Response shapes parsed here:
//   Cursor Cloud Agents API  GET /v1/models → { items: [{ id, displayName?, ... }] }
//   OpenAI-compatible        GET /models   → { data: [{ id, ... }] }
//   Anthropic                GET /v1/models → { data: [{ id, display_name, ... }] }

export type AIProviderType =
  | 'openai'
  | 'anthropic'
  | 'local'
  | 'custom'
  | 'glm'
  | 'opencode'
  | 'cursor';

export interface ProviderModel {
  id: string;
  displayName?: string;
}

export interface ModelsResult {
  models: ProviderModel[];
  latency: number;
  error?: string;
}

export const CURSOR_BASE_URL = 'https://api.cursor.com/v1';
export const AUTO_MODEL_ID = 'auto';
export const AUTO_MODEL: ProviderModel = { id: AUTO_MODEL_ID, displayName: 'AUTO (Cursor default)' };

// Cursor's edge 403s entire networks/regions - the same key can work from a
// different network. Shared by test-connection and list-models so both say the
// same honest thing instead of blaming the key.
export const CURSOR_NETWORK_BLOCK_MSG =
  'Cursor refused this network (HTTP 403 from their edge). Your key may be fine - api.cursor.com is geo/network-blocked here. Try a VPN/different network, or use xAI/OpenAI for now.';

// --- Credential recognition on paste ----------------------------------------
// One row per recognizable key prefix; supporting a new provider is one line.
// Only prefixes with a verified real-world scheme ship here.
interface KeyDetectionRule {
  prefix: string;
  type: AIProviderType;
  name: string;
  baseUrl?: string;
  hint: string;
}

const KEY_DETECTIONS: KeyDetectionRule[] = [
  {
    prefix: 'crsr_',
    type: 'cursor',
    name: 'Cursor',
    baseUrl: CURSOR_BASE_URL,
    hint: 'Cursor key detected - type, name and base URL set automatically.',
  },
];

export interface KeyDetection {
  type: AIProviderType;
  name: string;
  baseUrl?: string;
  hint: string;
}

// --- Liara (JWT keys) --------------------------------------------------------
// Liara AI (ai.liara.ir) issues JWT keys: header.payload.signature with payload
// claims { key, type: 'ai_key', iat }. Detection must decode the payload - a
// prefix rule cannot recognize a JWT. Verified live: GET /models -> 222 models,
// chat with anthropic/claude-opus-5 -> 200 (2026-09-12).
export const LIARA_BASE_HINT = 'https://ai.liara.ir/api/<project-id>/v1';

function base64UrlDecode(input: string): string | null {
  try {
    const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    // decodeURIComponent+escape-free path: JSON payloads here are ASCII-safe,
    // but use the unicode-safe atob trick anyway.
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Recognize a Liara JWT key by its payload claims (classification only - the
 *  server verifies the signature; we never assert validity, only origin). */
export function detectLiaraKey(key: string): KeyDetection | null {
  const trimmed = String(key || '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) return null;
  const payloadRaw = base64UrlDecode(parts[1]);
  if (!payloadRaw) return null;
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(payloadRaw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (payload.type !== 'ai_key' || typeof payload.key !== 'string' || !payload.key) return null;
  return {
    type: 'openai', // Liara speaks the OpenAI protocol (/chat/completions)
    name: 'Liara AI',
    baseUrl: LIARA_BASE_HINT,
    hint: 'Liara AI key detected (JWT ai_key). Set the base URL to your Liara project endpoint: ' + LIARA_BASE_HINT,
  };
}

export function detectProviderFromKey(key: string): KeyDetection | null {
  const trimmed = String(key || '').trim();
  if (!trimmed) return null;
  return KEY_DETECTIONS.find((d) => trimmed.startsWith(d.prefix)) || detectLiaraKey(trimmed);
}

// --- Model-list parsing -------------------------------------------------------

interface RawModelEntry {
  id?: unknown;
  displayName?: unknown;
  display_name?: unknown;
}

function extractRawItems(body: unknown): RawModelEntry[] {
  if (!body || typeof body !== 'object') return [];
  const record = body as Record<string, unknown>;
  for (const key of ['items', 'data']) {
    const list = record[key];
    if (Array.isArray(list)) {
      return list.filter((e): e is RawModelEntry => !!e && typeof e === 'object');
    }
  }
  return [];
}

/**
 * Normalize any of the three documented model-list shapes into ProviderModel[].
 * Deduplicates by id, drops entries without a usable id, and (for Cursor)
 * prepends the AUTO entry: per the Cloud Agents API, omitting `model` on
 * create resolves the user's default, so AUTO is a real, first-class choice.
 */
export function parseModelList(body: unknown, opts: { includeAuto?: boolean } = {}): ProviderModel[] {
  const seen = new Set<string>(opts.includeAuto ? [AUTO_MODEL_ID] : []);
  const models: ProviderModel[] = [];
  for (const entry of extractRawItems(body)) {
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const displayName =
      typeof entry.displayName === 'string' && entry.displayName.trim()
        ? entry.displayName.trim()
        : typeof entry.display_name === 'string' && entry.display_name.trim()
          ? entry.display_name.trim()
          : undefined;
    models.push(displayName && displayName !== id ? { id, displayName } : { id });
  }
  return opts.includeAuto ? [AUTO_MODEL, ...models] : models;
}
