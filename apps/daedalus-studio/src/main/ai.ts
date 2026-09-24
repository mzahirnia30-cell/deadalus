// AI provider communication — runs in the main process (no CORS, keys stay local)
import { ipcMain } from 'electron';
import * as net from 'net';
import { CURSOR_NETWORK_BLOCK_MSG, parseModelList, type ModelsResult } from './providerModels';

export interface TextPart { type: 'text'; text: string }
export interface ImagePart { type: 'image_url'; image_url: { url: string } }
export type MessageContent = string | Array<TextPart | ImagePart>;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: MessageContent;
}

export interface ProviderConfig {
  type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
  baseUrl: string;
  apiKey: string;
  model: string;
}

// Cursor Cloud Agents run lifecycle (per https://cursor.com/docs/cloud-agent/api/endpoints)
interface CursorRun {
  id: string;
  status: 'CREATING' | 'RUNNING' | 'FINISHED' | 'ERROR' | 'CANCELLED' | 'EXPIRED';
  result?: string;
  error?: string;
}

// Poll interval and hard cap for Cursor agent runs (runs typically take 30-60s).
const CURSOR_POLL_MS = 5000;
const CURSOR_TIMEOUT_MS = 10 * 60 * 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  /**
   * Models to try, in order, when the configured one produces no text at all.
   * A gateway's free tier can answer HTTP 200 from an upstream that emits only
   * internal reasoning (observed live on Kilo, 2026-09-18), which used to reach
   * the user as an empty bubble. The keyless built-in brain supplies its list.
   */
  fallbackModels?: string[];
}

export interface ChatResult {
  content: string;
  model: string;
  tokensUsed: number;
  latency: number;
  // Present on Cursor turns: lets the UI show the agent run URL / progress.
  cursorAgentId?: string;
  cursorRunId?: string;
  // Present when a provider rejected the saved model id (e.g. Liara rotated its
  // catalog) and this layer healed it: the stale model, and the allowed list the
  // gateway reported. The renderer persists the healed model back into settings.
  healedFrom?: string;
  allowedModels?: string[];
}

// ---- Streaming events pushed to the renderer over 'ai:chat-delta' ----------
export interface StreamEvent {
  type: 'status' | 'delta' | 'done' | 'error';
  runId: string;
  text?: string;
  message?: string;
  result?: ChatResult;
}

export interface ConnectionTestResult {
  connected: boolean;
  latency: number;
  detail?: string;
  error?: string;
}

// Long-context work (whole ArchDaily briefings, long design plans) needs room:
// 5 minutes per request and the model's full output window. Truncation was the
// single most common cause of "it stopped mid-answer", so nothing is capped here.
const DEFAULT_TIMEOUT = 300000;

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '...' : text;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

function describeSocketError(err: NodeJS.ErrnoException): string {
  switch (err.code) {
    case 'ECONNREFUSED': return 'Connection refused - is the service running and the port correct?';
    case 'EHOSTUNREACH': return 'Host unreachable';
    case 'ETIMEDOUT': return 'Connection timed out';
    case 'ENOTFOUND': return 'Host not found';
    default: return err.message || 'Connection failed';
  }
}

export function tcpPing(host: string, port: number, timeoutMs = 3000): Promise<{ connected: boolean; latency: number; error?: string }> {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const socket = new net.Socket();
    let settled = false;
    const done = (connected: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ connected, latency: Date.now() - startTime, error });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false, 'Connection timed out after ' + timeoutMs + 'ms'));
    socket.once('error', (err: NodeJS.ErrnoException) => done(false, describeSocketError(err)));
    socket.connect(port, host);
  });
}

function parseDataUrl(dataUrl: string): { mediaType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mediaType: match[1], data: match[2] };
}

// ---- Liara-style model self-heal --------------------------------------------
// Some gateways (verified live on Liara, 2026-09) rotate their model catalog
// and answer 400 with `"model" must be one of [...]` listing the allowed ids.
// Instead of surfacing that raw, we map the saved model onto the allowed list:
// exact id → same vendor prefix → first non-":online" id. The caller retries
// once with the healed model and reports healedFrom so the UI can persist it.

const MODEL_ID_RE = /[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*/g;

export function extractAllowedModels(body: string): string[] {
  if (!body) return [];
  const ids = body.match(MODEL_ID_RE) || [];
  return [...new Set(ids.map((s) => s.replace(/[,)"'\]]+$/, '')))].filter((s) => s.length > 2);
}

/** Ids a gateway serves without credentials: any `*:free` id, and Kilo's free router. */
export function isKeylessModel(id: string): boolean {
  return /:free$/i.test(id) || id === 'kilo-auto/free';
}

export function pickHealedModel(current: string, allowed: string[]): string | null {
  if (!allowed.length) return null;
  const cur = (current || '').trim();
  if (!cur) return null;
  if (allowed.includes(cur)) return cur;
  const bare = (m: string) => m.replace(/:online$/i, '');
  const exactBare = allowed.find((m) => bare(m) === bare(cur));
  if (exactBare) return exactBare;
  // A keyless id must heal to another keyless id: any other id answers 401
  // PAID_MODEL_AUTH_REQUIRED (verified live on Kilo, 2026-09-18).
  const keyless = isKeylessModel(cur);
  const pool = keyless ? allowed.filter((m) => isKeylessModel(m)) : allowed;
  // A keyless id with no keyless candidate must NOT "heal" into a paid one: that
  // only converts a 404 into a 401 (PAID_MODEL_AUTH_REQUIRED). Report instead.
  if (!pool.length) return null;
  const vendor = cur.includes('/') ? cur.split('/')[0] : '';
  if (vendor) {
    const sameVendor = pool.filter((m) => m.startsWith(vendor + '/') && !/:online$/i.test(m));
    if (sameVendor.length) return sameVendor[0];
  }
  const firstPlain = pool.find((m) => !/:online$/i.test(m));
  return firstPlain || pool[0] || (keyless ? null : allowed[0]) || null;
}

/**
 * The models one request may use, in order: the configured one first, then the
 * caller's fallbacks (deduped, capped so a turn cannot fan out unboundedly).
 */
function modelChain(config: ProviderConfig, options: ChatOptions): string[] {
  const chain = [config.model, ...(options.fallbackModels ?? [])];
  return [...new Set(chain.filter((m) => typeof m === 'string' && m.trim() !== ''))].slice(0, 3);
}

function isModelListError(status: number, body: string): boolean {
  return status === 400 && /must be one of/i.test(body);
}

// A second flavour of the same problem: Kilo answers a rotated catalog with 404
// `model_not_found` and NO allowed list to parse (verified live 2026-09-18), so
// the gateway's own /models catalog is read instead.
function isCatalogMissError(status: number, body: string): boolean {
  return (status === 404 || status === 400) && /model_not_found|does not exist/i.test(body);
}

async function fetchCatalogIds(config: ProviderConfig): Promise<string[]> {
  try {
    const res = await fetchWithTimeout(normalizeBaseUrl(config.baseUrl) + '/models', {
      headers: config.apiKey ? { Authorization: 'Bearer ' + config.apiKey } : {},
    }, 30_000);
    if (!res.ok) return [];
    const body = (await res.json()) as { data?: Array<{ id?: unknown }>; models?: Array<{ id?: unknown }> };
    const rows = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : [];
    return rows.map((r) => (r && typeof r.id === 'string' ? r.id : '')).filter(Boolean);
  } catch {
    return [];
  }
}

async function healAndRetryModel(
  config: ProviderConfig,
  status: number,
  body: string,
  redo: (healedConfig: ProviderConfig) => Promise<Response>
): Promise<{ response: Response; healedFrom?: string; allowedModels?: string[] } | null> {
  const withList = isModelListError(status, body);
  if (!withList && !isCatalogMissError(status, body)) return null;
  const healed = pickHealedModel(config.model, withList ? extractAllowedModels(body) : await fetchCatalogIds(config));
  if (!healed || healed === config.model) return null;
  const response = await redo({ ...config, model: healed });
  // allowedModels is what the renderer rewrites the saved model with, so it stays
  // a single id: a live catalog is hundreds of entries and would cross IPC whole.
  if (response.ok) return { response, healedFrom: config.model, allowedModels: [healed] };
  return null; // heal didn't take: surface the ORIGINAL error below
}

// ---- OpenAI-compatible (Liara, OpenCode Zen, GLM, Ollama, xAI, ...) ---------
interface OpenAIUsage { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number }

// Exported for the live gateway contract test (test/chat-kilo.test.mjs), which
// drives these exact functions against api.kilo.ai — the same code the app runs.
export async function callOpenAICompatible(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
  signal?: AbortSignal
): Promise<ChatResult> {
  const startTime = Date.now();
  const endpoint = normalizeBaseUrl(config.baseUrl) + '/chat/completions';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = 'Bearer ' + config.apiKey;

  const body = (model: string) => JSON.stringify({
    model,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 65536,
  });

  const candidates = modelChain(config, options);
  let healedFrom: string | undefined;
  let allowedModels: string[] | undefined;
  let firstError: string | undefined; // the ORIGINAL configured-model error, surfaced only if every candidate fails
  let fellThrough = false; // a candidate failed non-ok and a later one answered
  let model = config.model;
  let tokensUsed = 0;
  const empty: string[] = [];
  const retried = new Set<string>();

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    let response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: body(candidate),
    }, DEFAULT_TIMEOUT, signal);

    if (!response.ok) {
      const errBody = await response.text();
      const healed = await healAndRetryModel(config, response.status, errBody, (cfg) =>
        fetchWithTimeout(endpoint, { method: 'POST', headers, body: body(cfg.model) }, DEFAULT_TIMEOUT, signal)
      );
      if (healed) {
        response = healed.response;
        healedFrom = healed.healedFrom;
        allowedModels = healed.allowedModels;
      } else if (response.status === 401 || response.status === 403) {
        // Auth is a real, deterministic reason — report it immediately. Same rule
        // the stream path encodes: "a 401 is not worth retrying or falling through".
        throw new Error('Provider error ' + response.status + ': ' + truncate(errBody, 500));
      } else {
        // A heal that did not take (saturated upstream, unreachable catalog) must
        // not mask the caller's remaining fallbacks — but the LAST candidate
        // reports the ORIGINAL error, never a swallowed one.
        if (!firstError) firstError = 'Provider error ' + response.status + ': ' + truncate(errBody, 500);
        if (i < candidates.length - 1) {
          fellThrough = true;
          continue;
        }
        throw new Error(firstError);
      }
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string; reasoning?: string; reasoning_content?: string } }>;
      usage?: OpenAIUsage;
      model?: string;
    };
    if (data.model) model = data.model;
    tokensUsed = (data.usage && data.usage.total_tokens) || tokensUsed;
    // Same reasoning-model shape as the stream reader: `content` can be null while
    // the answer sits in `reasoning` (Kilo free tier, live 2026-09-18).
    const msg = data.choices?.[0]?.message;
    const content = msg?.content || msg?.reasoning || msg?.reasoning_content || '';
    if (content.trim()) {
      const result: ChatResult = { content, model, tokensUsed, latency: Date.now() - startTime };
      if (healedFrom) { result.healedFrom = healedFrom; result.allowedModels = allowedModels; }
      else if (fellThrough && model !== config.model) {
        // Chain fall-through healed the turn: report it like a catalog heal so the
        // UI can persist the id that actually answered instead of the dead one.
        result.healedFrom = config.model;
        result.allowedModels = [model];
      }
      return result;
    }
    // A silent 2xx is not an answer: retry the same id once (the gateway routes
    // each request to a different upstream), then move to the next candidate.
    if (!retried.has(candidate)) { retried.add(candidate); i--; continue; }
    empty.push(candidate);
  }

  // Never hand back an empty bubble: say which models were tried and gave nothing.
  throw new Error('Provider returned no text (tried: ' + (empty.join(', ') || config.model) + ')');
}

// ---- SSE chunk reading ------------------------------------------------------
// Gateways answer HTTP 200 and only then report trouble *inside* the stream:
// Kilo's free tier emits `{"choices":[],"error":{...provider_overloaded}}`
// (captured live 2026-09-18). Treating that as "no delta" produced an empty reply
// with no explanation, so every payload is decoded into one explicit shape and
// the stream loop decides between retrying, failing and emitting.
export interface StreamChunk {
  model?: string;
  delta?: string;
  tokens?: number;
  done?: boolean;
  /** Upstream is merely busy — worth one silent retry before the first token. */
  transient?: string;
  /** Real failure — must be reported, never swallowed. */
  error?: string;
}

const TRANSIENT_STREAM_RE = /overload|rate.?limit|temporar|try again|503|502|504|timeout|timed out/i;

export function readStreamChunk(payload: string): StreamChunk {
  if (payload === '[DONE]') return { done: true };
  let raw: {
    model?: string;
    choices?: Array<{ delta?: { content?: string; reasoning?: string; reasoning_content?: string } }>;
    usage?: OpenAIUsage;
    error?: { code?: number | string; message?: string };
  };
  try {
    raw = JSON.parse(payload) as typeof raw;
  } catch {
    return {}; // comment lines, keep-alives, half-written frames
  }
  if (raw.error) {
    const message = String(raw.error.message || raw.error.code || 'provider error');
    return TRANSIENT_STREAM_RE.test(message) ? { transient: message } : { error: message };
  }
  const out: StreamChunk = {};
  if (raw.model) out.model = raw.model;
  if (raw.usage?.total_tokens) out.tokens = raw.usage.total_tokens;
  // Kilo's free tier routes to reasoning models that put the whole answer in
  // `reasoning` with `content: null` (seen live 2026-09-18): reading only `content`
  // produced an empty bubble, the exact "the AI is not in it" symptom. Reasoning
  // text is used as the reply when no content field is present.
  const streamDelta = raw.choices?.[0]?.delta;
  const delta = streamDelta?.content || streamDelta?.reasoning || streamDelta?.reasoning_content;
  if (delta) out.delta = delta;
  return out;
}

// ---- Streaming variants ------------------------------------------------------
// SSE line reader: yields data payloads of an `text/event-stream` response.
async function* sseData(res: Response): AsyncGenerator<string> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (line.startsWith('data:')) yield line.slice(5).trim();
        // event:/id:/comment lines and blank separators are ignored
      }
    }
    const rest = buf.trim();
    if (rest.startsWith('data:')) yield rest.slice(5).trim();
  } finally {
    try { reader.releaseLock(); } catch { /* already closed */ }
  }
}

export async function streamOpenAICompatible(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
  onDelta: (text: string) => void,
  signal?: AbortSignal
): Promise<ChatResult> {
  const startTime = Date.now();
  const endpoint = normalizeBaseUrl(config.baseUrl) + '/chat/completions';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = 'Bearer ' + config.apiKey;

  const mkBody = (model: string) => JSON.stringify({
    model,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 65536,
    stream: true,
  });

  let content = '';
  let model = config.model;
  let tokensUsed = 0;
  let healedFrom: string | undefined;
  let allowedModels: string[] | undefined;
  const empty: string[] = [];
  const retried = new Set<string>();
  const chain = modelChain(config, options);

  // One candidate at a time, and the next one is tried only while nothing has
  // reached the user yet: a busy upstream or a silent one is survivable, whereas
  // text already on screen must not be rewritten.
  for (let i = 0; i < chain.length; i++) {
    const candidate = chain[i];
    let response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: mkBody(candidate),
    }, DEFAULT_TIMEOUT, signal);

    if (!response.ok) {
      const errBody = await response.text();
      const healed = await healAndRetryModel(config, response.status, errBody, (cfg) =>
        fetchWithTimeout(endpoint, { method: 'POST', headers, body: mkBody(cfg.model) }, DEFAULT_TIMEOUT, signal)
      );
      if (healed) {
        response = healed.response;
        healedFrom = healed.healedFrom;
        allowedModels = healed.allowedModels;
      } else {
        throw new Error('Provider error ' + response.status + ': ' + truncate(errBody, 500));
      }
    }

    for await (const payload of sseData(response)) {
      if (signal?.aborted) throw new Error('aborted');
      const chunk = readStreamChunk(payload);
      if (chunk.done) break;
      if (chunk.model) model = chunk.model;
      if (chunk.tokens) tokensUsed = chunk.tokens;
      if (chunk.delta) {
        content += chunk.delta;
        onDelta(chunk.delta);
      }
      if (chunk.error) throw new Error('Provider stream error: ' + chunk.error);
      // A busy upstream is retryable while the user has seen nothing yet; once
      // text is on screen the fault is reported instead of rewritten.
      if (chunk.transient) {
        if (content.trim()) throw new Error('Provider stream error: ' + chunk.transient);
        break;
      }
    }

    if (content.trim()) break;
    // One silent second try of the same id (each request may land on a different
    // upstream), then the next candidate, then an honest failure.
    if (!retried.has(candidate)) { retried.add(candidate); i--; continue; }
    empty.push(candidate);
  }

  if (!content.trim()) {
    throw new Error('Provider returned no text (tried: ' + (empty.join(', ') || config.model) + ')');
  }

  const result: ChatResult = { content, model, tokensUsed, latency: Date.now() - startTime };
  if (healedFrom) { result.healedFrom = healedFrom; result.allowedModels = allowedModels; }
  return result;
}

async function streamAnthropic(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
  onDelta: (text: string) => void,
  signal?: AbortSignal
): Promise<ChatResult> {
  const startTime = Date.now();
  const endpoint = normalizeBaseUrl(config.baseUrl) + '/messages';

  let systemText = '';
  const apiMessages: unknown[] = [];
  for (const msg of messages) {
    if (msg.role === 'system') {
      systemText += (systemText ? '\n' : '') + (typeof msg.content === 'string' ? msg.content : '');
      continue;
    }
    if (Array.isArray(msg.content)) {
      const blocks = msg.content.map((part) => {
        if (part.type === 'text') return { type: 'text', text: part.text };
        const parsed = parseDataUrl(part.image_url.url);
        if (!parsed) throw new Error('Unsupported image format - expected a base64 data URL');
        return { type: 'image', source: { type: 'base64', media_type: parsed.mediaType, data: parsed.data } };
      });
      apiMessages.push({ role: msg.role, content: blocks });
    } else {
      apiMessages.push({ role: msg.role, content: msg.content });
    }
  }

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: options.maxTokens ?? 65536,
      temperature: options.temperature ?? 0.7,
      ...(systemText ? { system: systemText } : {}),
      messages: apiMessages,
      stream: true,
    }),
  }, DEFAULT_TIMEOUT, signal);

  if (!response.ok) {
    const body = await response.text();
    throw new Error('Provider error ' + response.status + ': ' + truncate(body, 500));
  }

  let content = '';
  let model = config.model;
  let tokensUsed = 0;
  for await (const payload of sseData(response)) {
    if (signal?.aborted) throw new Error('aborted');
    let ev: { type?: string; delta?: { type?: string; text?: string }; message?: { model?: string; usage?: { input_tokens?: number } }; usage?: { output_tokens?: number; input_tokens?: number } };
    try { ev = JSON.parse(payload); } catch { continue; }
    if (ev.type === 'message_start' && ev.message) {
      if (ev.message.model) model = ev.message.model;
      if (ev.message.usage?.input_tokens) tokensUsed += ev.message.usage.input_tokens;
    } else if (ev.type === 'content_block_delta' && ev.delta?.text) {
      content += ev.delta.text;
      onDelta(ev.delta.text);
    } else if (ev.type === 'message_delta' && ev.usage?.output_tokens) {
      tokensUsed += ev.usage.output_tokens;
    } else if (ev.type === 'message_stop') {
      break;
    } else if (ev.type === 'error') {
      throw new Error('Anthropic stream error: ' + JSON.stringify(ev).slice(0, 300));
    }
  }
  return { content, model, tokensUsed, latency: Date.now() - startTime };
}

/**
 * Cursor provider — the REAL API, honestly mapped.
 *
 * Cursor's API (api.cursor.com, crsr_ keys) has NO OpenAI /v1/chat/completions
 * endpoint (open feature request: forum.cursor.com/t/.../164522). What it does
 * have is the Cloud Agents API:
 *   POST /v1/agents            → create agent + initial run (no-repo allowed)
 *   GET  /v1/agents/{id}/runs/{runId} → poll; terminal runs carry `result`
 *   GET  /v1/models            → model list (used by Test Connection)
 *
 * Chat therefore enqueues a cloud agent run and polls until it finishes.
 * Replies are NOT instant: expect roughly 30-60 seconds per turn.
 * Streaming: Cursor has no token stream, so we emit status updates instead and
 * one final delta with the whole result.
 */
async function callCursorAgent(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
  onStatus?: (text: string) => void,
  signal?: AbortSignal
): Promise<ChatResult> {
  const startTime = Date.now();
  const base = normalizeBaseUrl(config.baseUrl) || 'https://api.cursor.com/v1';

  // Flatten the conversation into one prompt: the agents API takes a single text,
  // not a message array. System context first, then the dialogue.
  const prompt = messages
    .map((m) => {
      const text = typeof m.content === 'string' ? m.content : '';
      if (m.role === 'system') return '[System instructions]\n' + text;
      if (m.role === 'user') return '[User]\n' + text;
      return '[Assistant]\n' + text;
    })
    .filter(Boolean)
    .join('\n\n');

  onStatus?.('Creating Cursor cloud agent run…');
  const createRes = await fetchWithTimeout(base + '/agents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + config.apiKey,
    },
    body: JSON.stringify({
      prompt: { text: prompt },
      // config.model is a real model ID from GET /v1/models (e.g. composer-2).
      // Omitting it lets Cursor resolve user/team defaults.
      ...(config.model && config.model !== 'auto'
        ? { model: { id: config.model } }
        : {}),
    }),
  }, 30000, signal);

  if (!createRes.ok) {
    const body = await createRes.text();
    throw new Error('Cursor agent create failed ' + createRes.status + ': ' + truncate(body, 500));
  }

  const created = (await createRes.json()) as { agent?: { id?: string }; run?: { id?: string } };
  const agentId = created.agent?.id;
  const runId = created.run?.id;
  if (!agentId || !runId) {
    throw new Error('Cursor API returned no agent/run id (unexpected response shape)');
  }
  onStatus?.('Run ' + runId + ' queued — polling every ' + (CURSOR_POLL_MS / 1000) + 's (real work takes 30–60s)…');

  // Poll the run until terminal (FINISHED carries the final assistant text).
  const deadline = Date.now() + CURSOR_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('aborted');
    await sleep(CURSOR_POLL_MS);
    const pollRes = await fetchWithTimeout(
      base + '/agents/' + encodeURIComponent(agentId) + '/runs/' + encodeURIComponent(runId),
      { headers: { Authorization: 'Bearer ' + config.apiKey } },
      15000,
      signal
    );
    if (!pollRes.ok) {
      // A single transient poll failure shouldn't kill a 10-minute run.
      if (pollRes.status >= 500 || pollRes.status === 429) continue;
      const body = await pollRes.text();
      throw new Error('Cursor run poll failed ' + pollRes.status + ': ' + truncate(body, 300));
    }
    const run = (await pollRes.json()) as CursorRun;
    if (run.status === 'RUNNING') onStatus?.('Run ' + runId + ' still executing…');
    if (run.status === 'FINISHED') {
      return {
        content: run.result || '(agent finished with no text result)',
        model: config.model || 'cursor-agent',
        tokensUsed: 0, // token counts live on GET /agents/{id}/usage, not the run
        latency: Date.now() - startTime,
        cursorAgentId: agentId,
        cursorRunId: runId,
      };
    }
    if (run.status === 'ERROR' || run.status === 'CANCELLED' || run.status === 'EXPIRED') {
      throw new Error('Cursor agent run ended with status ' + run.status);
    }
  }
  throw new Error('Cursor agent run timed out after 10 minutes (run ' + runId + ')');
}

async function callAnthropic(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
  signal?: AbortSignal
): Promise<ChatResult> {
  const startTime = Date.now();
  const endpoint = normalizeBaseUrl(config.baseUrl) + '/messages';

  let systemText = '';
  const apiMessages: unknown[] = [];
  for (const msg of messages) {
    if (msg.role === 'system') {
      systemText += (systemText ? '\n' : '') + (typeof msg.content === 'string' ? msg.content : '');
      continue;
    }
    if (Array.isArray(msg.content)) {
      const blocks = msg.content.map((part) => {
        if (part.type === 'text') return { type: 'text', text: part.text };
        const parsed = parseDataUrl(part.image_url.url);
        if (!parsed) throw new Error('Unsupported image format - expected a base64 data URL');
        return { type: 'image', source: { type: 'base64', media_type: parsed.mediaType, data: parsed.data } };
      });
      apiMessages.push({ role: msg.role, content: blocks });
    } else {
      apiMessages.push({ role: msg.role, content: msg.content });
    }
  }

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: options.maxTokens ?? 65536,
      temperature: options.temperature ?? 0.7,
      ...(systemText ? { system: systemText } : {}),
      messages: apiMessages,
    }),
  }, DEFAULT_TIMEOUT, signal);

  if (!response.ok) {
    const body = await response.text();
    throw new Error('Provider error ' + response.status + ': ' + truncate(body, 500));
  }

  const data = (await response.json()) as {
    content?: Array<{ type: string; text?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number };
    model?: string;
  };
  const textBlocks = Array.isArray(data.content)
    ? data.content.filter((b) => b.type === 'text').map((b) => b.text || '').join('\n')
    : '';
  const tokensUsed = data.usage ? (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0) : 0;
  return { content: textBlocks, model: data.model || config.model, tokensUsed, latency: Date.now() - startTime };
}

async function testProviderConnection(config: ProviderConfig): Promise<ConnectionTestResult> {
  const startTime = Date.now();
  const base = normalizeBaseUrl(config.baseUrl);
  try {
    const headers: Record<string, string> = {};
    if (config.apiKey && config.type !== 'local') headers['Authorization'] = 'Bearer ' + config.apiKey;
    const response = await fetchWithTimeout(base + '/models', { method: 'GET', headers }, 10000);
    if (response.ok) {
      // One body read for the whole reachable + model-count decision. Reading
      // once avoids a wasted clone() + double deserialization on every test.
      let detail = "Reachable";
      let bodyText = "";
      try {
        bodyText = await response.text();
      } catch {
        // body unreadable - endpoint still reachable, but we cannot introspect it
      }
      if (config.type === "cursor" && /cloudflare/i.test(bodyText)) {
        detail = "Reachable (Cloudflare front page)";
      }
      try {
        // Cursor returns { items: [...] }, OpenAI { data: [...] } - parseModelList reads both.
        const count = parseModelList(JSON.parse(bodyText)).length;
        if (count) detail = "Reachable - " + count + " models available";
      } catch {
        // non-JSON response still means the endpoint is reachable
      }
      return { connected: true, latency: Date.now() - startTime, detail };
    }
    if (response.status === 401 || response.status === 403) {
      // Cursor's edge (Cloudflare) 403s entire networks/regions - the same key
      // can work from a different network. Say that instead of blaming the key.
      const blockedNet = config.type === 'cursor' && response.status === 403;
      return {
        connected: false,
        latency: Date.now() - startTime,
        error: blockedNet
          ? CURSOR_NETWORK_BLOCK_MSG
          : 'Authentication failed (HTTP ' + response.status + ') - check your API key',
      };
    }
    return { connected: false, latency: Date.now() - startTime, error: 'Endpoint responded with HTTP ' + response.status };
  } catch (err) {
    let host = base;
    let port = 443;
    try {
      const url = new URL(base);
      host = url.hostname;
      port = url.port ? parseInt(url.port, 10) : (url.protocol === 'https:' ? 443 : 80);
    } catch {
      // keep defaults
    }
    const ping = await tcpPing(host, port, 4000);
    return {
      connected: false,
      latency: Date.now() - startTime,
      error: ping.connected
        ? 'Service is listening on port ' + port + ' but did not answer the HTTP request'
        : (ping.error || 'Could not reach ' + host),
    };
  }
}

/**
 * Live capability discovery: fetch the provider's model catalog so the UI never
 * hardcodes one. Cursor's GET /v1/models returns { items: [...] } (NOT the
 * OpenAI { data: [...] } shape) and its AUTO entry is a real choice: omitting
 * `model` on agent create resolves the account default (see providerModels.ts).
 */
export async function listProviderModels(config: ProviderConfig): Promise<ModelsResult> {
  const startTime = Date.now();
  const base = normalizeBaseUrl(config.baseUrl) || defaultModelsBaseUrl(config.type);
  const headers: Record<string, string> = {};
  if (config.type === 'anthropic') {
    headers['x-api-key'] = config.apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (config.apiKey) {
    headers['Authorization'] = 'Bearer ' + config.apiKey;
  }
  try {
    // All three protocols hang the catalog off {base}/models (bases already include /v1).
    const response = await fetchWithTimeout(base + '/models', { method: 'GET', headers }, 15000);
    if (!response.ok) {
      const body = await response.text();
      if (response.status === 401 || response.status === 403) {
        return {
          models: [],
          latency: Date.now() - startTime,
          error:
            config.type === 'cursor' && response.status === 403
              ? CURSOR_NETWORK_BLOCK_MSG
              : 'Authentication failed (HTTP ' + response.status + ') - check your API key',
        };
      }
      return { models: [], latency: Date.now() - startTime, error: 'Endpoint responded with HTTP ' + response.status + ': ' + truncate(body, 200) };
    }
    return { models: parseModelList(await response.json(), { includeAuto: config.type === 'cursor' }), latency: Date.now() - startTime };
  } catch (err) {
    return { models: [], latency: Date.now() - startTime, error: err instanceof Error ? err.message : 'Model list request failed' };
  }
}

function defaultModelsBaseUrl(type: ProviderConfig['type']): string {
  switch (type) {
    case 'openai': return 'https://api.openai.com/v1';
    case 'anthropic': return 'https://api.anthropic.com/v1';
    case 'opencode': return 'https://opencode.ai/zen/v1';
    case 'glm': return 'https://open.bigmodel.cn/api/paas/v4';
    case 'cursor': return 'https://api.cursor.com/v1';
    default: return 'http://localhost:11434/v1';
  }
}

// ---- Streaming run registry (for abort) -------------------------------------
const activeRuns = new Map<string, AbortController>();

function runId(): string {
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

interface TranscribeOptions { language?: string; model?: string }

async function transcribeAudio(
  config: ProviderConfig,
  audio: { base64: string; mime?: string; name?: string },
  opts?: TranscribeOptions
): Promise<{ text: string; model: string }> {
  if (config.type === 'anthropic' || config.type === 'cursor') {
    throw new Error(config.type === 'anthropic'
      ? 'Anthropic has no audio transcription endpoint — use an OpenAI-compatible provider for voice input.'
      : 'Cursor has no audio transcription endpoint — use an OpenAI-compatible provider for voice input.');
  }
  const base = normalizeBaseUrl(config.baseUrl);
  const headers: Record<string, string> = {};
  if (config.apiKey) headers['Authorization'] = 'Bearer ' + config.apiKey;
  const blob = new Blob([Buffer.from(audio.base64 || '', 'base64')], { type: audio.mime || 'audio/webm' });
  const form = new FormData();
  form.append('file', blob, audio.name || 'speech.webm');
  form.append('model', opts?.model || 'whisper-1');
  if (opts?.language) form.append('language', opts.language);
  const res = await fetchWithTimeout(base + '/audio/transcriptions', { method: 'POST', headers, body: form }, 60000);
  if (!res.ok) {
    const body = await res.text();
    throw new Error('Transcription error ' + res.status + ': ' + truncate(body, 300));
  }
  const data = (await res.json()) as { text?: string };
  return { text: (data.text || '').trim(), model: opts?.model || 'whisper-1' };
}

// ---- Image generation ------------------------------------------------------
// The gateway catalogs already carry the image models (Kilo lists
// google/gemini-3-pro-image-preview, google/gemini-3.1-flash-image,
// openai/gpt-5-image, …), but a signed-out free tier answers every one of them
// with {code:"PAID_MODEL_AUTH_REQUIRED"} — verified live 2026-09-21. So this
// layer NEVER invents pixels: on failure it returns the provider's own words,
// and the UI points at the switch that fixes it.

/** Highest-quality default (Nano Banana Pro). Overridable per call. */
export const IMAGE_MODEL_DEFAULT = 'google/gemini-3-pro-image-preview';

const IMAGE_MODEL_RE = /(image|banana|imagen|dall-?e|flux|sdxl|seedream)/i;

/** True for ids that can return pixels (not every "vision" model can). */
export function isImageModel(id: unknown): boolean {
  return IMAGE_MODEL_RE.test(String(id || ''));
}

export interface ImageRequest {
  prompt: string;
  /** Image id to call; falls back to the provider's configured model. */
  model?: string;
  /** Reference images (data URLs) that condition the generation. */
  refs?: string[];
  /** Free-form hint appended to the prompt, e.g. "3:2". */
  aspect?: string;
}

export interface ImageResult {
  ok: boolean;
  dataUrl?: string;
  model?: string;
  /** Decoded byte length — the UI shows it so a fake success is impossible. */
  bytes?: number;
  error?: string;
  /** The provider refused for lack of credentials: point at Settings → Providers. */
  needsAuth?: boolean;
  /** Every model id we actually called, in order. */
  tried?: string[];
}

export interface GeneratedImage { dataUrl: string; mime: string }

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

/** Upper bound on the decoded payload we accept (one 4K PNG ≈ 25 MB). */
const IMAGE_MAX_BYTES = 48 * 1024 * 1024;

export function dataUrlBytes(dataUrl: string): number {
  const m = DATA_URL_RE.exec(String(dataUrl || '').trim());
  if (!m) return 0;
  const b64 = m[2].replace(/\s+/g, '');
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

function asGeneratedImage(value: unknown): GeneratedImage | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  const data = DATA_URL_RE.exec(s);
  if (data) return { dataUrl: s, mime: data[1].toLowerCase() };
  // A gateway-hosted URL: usable directly, but not bytes we can verify.
  if (/^https?:\/\//i.test(s)) return { dataUrl: s, mime: 'image/url' };
  // A bare base64 payload (OpenAI /images/generations b64_json).
  if (s.length > 128 && /^[A-Za-z0-9+/=\r\n]+$/.test(s)) {
    return { dataUrl: 'data:image/png;base64,' + s.replace(/\s+/g, ''), mime: 'image/png' };
  }
  return null;
}

/**
 * Every image an OpenAI-compatible response can carry, across the three shapes
 * seen in the wild: `message.images[]`, `message.content[]` parts, and the
 * `/images/generations` envelope (`data[].b64_json` / `data[].url`). Pure, so
 * test/imageModels.test.mjs drives it directly.
 */
export function extractImages(payload: unknown): GeneratedImage[] {
  const out: GeneratedImage[] = [];
  const push = (v: unknown) => {
    const img = asGeneratedImage(v);
    if (img) out.push(img);
  };
  const pushPart = (part: unknown) => {
    if (!part || typeof part !== 'object') return push(part);
    const p = part as Record<string, unknown>;
    // `b64_json` is a LABELLED payload (OpenAI /images/generations), so it is
    // wrapped as-is — a 1×1 PNG is 92 characters and must not be mistaken for
    // an unlabelled string too short to be an image.
    if (typeof p.b64_json === 'string' && p.b64_json.trim()) {
      out.push({ dataUrl: 'data:image/png;base64,' + p.b64_json.replace(/\s+/g, ''), mime: 'image/png' });
      return;
    }
    const url = (p.image_url as { url?: unknown } | undefined)?.url;
    push(url ?? p.url ?? p.data ?? null);
  };

  const root = payload as { choices?: unknown[]; data?: unknown[] } | null;
  if (!root || typeof root !== 'object') return out;

  for (const choice of Array.isArray(root.choices) ? root.choices : []) {
    const message = (choice as { message?: Record<string, unknown> })?.message;
    if (!message) continue;
    const images = message.images;
    if (Array.isArray(images)) images.forEach(pushPart);
    else pushPart(images);
    const content = message.content;
    if (Array.isArray(content)) content.forEach(pushPart);
    else if (typeof content === 'string') {
      // Some gateways inline markdown: ![alt](data:image/png;base64,…)
      const md = /!\[[^\]]*\]\(([^)]+)\)/g;
      let m: RegExpExecArray | null;
      while ((m = md.exec(content))) push(m[1]);
    }
  }

  for (const item of Array.isArray(root.data) ? root.data : []) pushPart(item);
  return out;
}

/** The provider's own message, never a paraphrase. */
function providerError(status: number, body: string): string {
  let message = '';
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string; code?: string } | string };
    const err = parsed?.error;
    message = typeof err === 'string' ? err : String(err?.message || err?.code || '');
  } catch { /* not JSON: fall through to the raw body */ }
  const detail = message || truncate(body.replace(/\s+/g, ' ').trim(), 300);
  return 'Provider error ' + status + ': ' + (detail || 'no detail returned');
}

const NEEDS_AUTH_RE = /paid_model_auth|sign in|unauthor|authentication|invalid.*(token|key)|401|403/i;

const IMAGE_TIMEOUT = 240000;

/**
 * Generate one image. Chat-completions with the image modality is the shape every
 * OpenAI-compatible gateway in the app's catalog uses; `/images/generations` is
 * tried only when the first path failed for a non-credential reason.
 */
export async function generateImage(
  config: ProviderConfig,
  req: ImageRequest,
  signal?: AbortSignal
): Promise<ImageResult> {
  const prompt = String(req?.prompt || '').trim();
  if (!prompt) return { ok: false, error: 'An image prompt is required.' };
  if (!config || !config.baseUrl) {
    return { ok: false, error: 'No provider is configured for image generation — add one in Settings → Providers.' };
  }

  const base = normalizeBaseUrl(config.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = 'Bearer ' + config.apiKey;
  const model = (req.model || config.model || IMAGE_MODEL_DEFAULT).trim();
  const refs = (req.refs || []).filter((r) => typeof r === 'string' && r.trim());
  const text = req.aspect ? prompt + '\nAspect ratio: ' + req.aspect : prompt;
  const parts: Array<TextPart | ImagePart> = [{ type: 'text', text }];
  for (const ref of refs) parts.push({ type: 'image_url', image_url: { url: ref } });

  const tried: string[] = [model];
  let lastError = '';

  try {
    const res = await fetchWithTimeout(base + '/chat/completions', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: parts }],
        modalities: ['text', 'image'],
        temperature: 0.8,
      }),
    }, IMAGE_TIMEOUT, signal);
    const body = await res.text();
    if (res.ok) {
      let parsed: unknown = null;
      try { parsed = JSON.parse(body); } catch { /* handled below */ }
      const images = extractImages(parsed);
      const first = images[0];
      if (first) {
        const bytes = dataUrlBytes(first.dataUrl);
        if (!bytes || bytes > IMAGE_MAX_BYTES) {
          return { ok: false, model, tried, error: 'The gateway returned an image this build cannot store (' + bytes + ' bytes).' };
        }
        return { ok: true, dataUrl: first.dataUrl, model, bytes, tried };
      }
      lastError = 'The model answered with text only, no image: ' + truncate(body.replace(/\s+/g, ' ').trim(), 300);
    } else {
      lastError = providerError(res.status, body);
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Image request failed';
  }

  if (NEEDS_AUTH_RE.test(lastError)) {
    return { ok: false, model, tried, needsAuth: true, error: lastError };
  }

  // Second attempt: the DALL·E-style endpoint, for gateways that only expose it.
  try {
    const res = await fetchWithTimeout(base + '/images/generations', {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, prompt: text, n: 1, size: req.aspect || undefined, response_format: 'b64_json' }),
    }, IMAGE_TIMEOUT, signal);
    const body = await res.text();
    if (res.ok) {
      let parsed: unknown = null;
      try { parsed = JSON.parse(body); } catch { /* handled below */ }
      const first = extractImages(parsed)[0];
      if (first) {
        const bytes = dataUrlBytes(first.dataUrl);
        if (bytes && bytes <= IMAGE_MAX_BYTES) {
          return { ok: true, dataUrl: first.dataUrl, model, bytes, tried };
        }
        return { ok: false, model, tried, error: 'The gateway returned an image this build cannot store (' + bytes + ' bytes).' };
      }
      lastError = 'The model answered with text only, no image: ' + truncate(body.replace(/\s+/g, ' ').trim(), 300);
    } else if (!lastError) {
      lastError = providerError(res.status, body);
    }
  } catch (err) {
    if (!lastError) lastError = err instanceof Error ? err.message : 'Image request failed';
  }

  return { ok: false, model, tried, needsAuth: NEEDS_AUTH_RE.test(lastError), error: lastError || 'No image was generated.' };
}

// ---- Keyless free-model rescue (v1.9.3) ------------------------------------
// Verified live 2026-09-23: a KEYLESS config pointed at a paid model answers
// 401 PAID_MODEL_AUTH_REQUIRED (kilo-auto/efficient did), and the free tier
// itself answers 429/503 under load — either way a voice conversation dies
// right after the send. For keyless configs this walks verified-free models
// instead of dying, and a keyless paid model on the free gateway never even
// attempts the doomed first call. The list MIRRORS renderer
// aiService.BUILTIN_FREE_MODELS (that file touches `window`, main cannot
// import it): test/conversationFreeApi.test.mjs fails if the two ever drift.
const KEYLESS_FREE_BASE = 'https://api.kilo.ai/api/gateway';

// Attempt clock: a stream that produces nothing for this long is dead. Without
// it a provider that opens the SSE connection and then goes silent never
// resolves — the run never finishes and the conversation loop stays locked
// forever (observed live: 1 event, then silence, no error).
const RESCUE_ATTEMPT_MS = 180_000;
const RESCUE_TICK_MS = 5_000;
const KEYLESS_FREE_MODELS = ['kilo-auto/free', 'nex-agi/nex-n2.5-mini:free', 'qwen/qwen3.8-27b:free', 'z-ai/glm-5.2:free'];
const FREE_RETRYABLE = /PAID_MODEL_AUTH_REQUIRED|need to sign in|unauthorized|invalid.{0,12}key|401|404|429|503|model_not_found|model must be one of|rate.?limit|overloaded|temporarily/i;

function rescueCandidates(config: ProviderConfig): ProviderConfig[] {
  if (config.apiKey) return [config]; // a real key is never second-guessed
  const base = String(config.baseUrl || '').replace(/\/+$/, '');
  const isKilo = base === KEYLESS_FREE_BASE;
  const withModel = (model: string): ProviderConfig => ({ ...config, model });
  const toFreeGateway = (model: string): ProviderConfig => ({
    ...config,
    type: 'openai',
    baseUrl: KEYLESS_FREE_BASE,
    model,
  });
  if (isKilo) {
    const paid = !/^kilo-auto\/free$|:free$/.test(String(config.model || ''));
    const primary = paid ? toFreeGateway(KEYLESS_FREE_MODELS[0]) : config;
    const rest = KEYLESS_FREE_MODELS.filter((m) => m !== primary.model).map(withModel);
    return [primary, ...rest];
  }
  // Other keyless providers (e.g. OpenCode Zen with no key): try theirs once,
  // then the free gateway as the honest rescue.
  const rest = KEYLESS_FREE_MODELS.filter((m) => m !== config.model).map(toFreeGateway);
  return [config, ...rest];
}

async function withRescue<T>(
  config: ProviderConfig,
  run: (cfg: ProviderConfig) => Promise<T>,
  onSwitch?: (model: string) => void
): Promise<T> {
  const candidates = rescueCandidates(config);
  let lastErr: unknown = new Error('no candidate attempted');
  for (let i = 0; i < candidates.length; i += 1) {
    try {
      return await run(candidates[i]);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const rescuable = i < candidates.length - 1 && FREE_RETRYABLE.test(msg);
      if (!rescuable) throw err; // a real failure is reported, never masked
      onSwitch?.(candidates[i + 1].model);
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw lastErr;
}

export function registerAIHandlers(): void {
  ipcMain.handle('ai:chat', async (_, config: ProviderConfig, messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult> => {
    if (!config || !config.baseUrl || !config.model) {
      throw new Error('AI provider is not configured correctly (missing base URL or model)');
    }
    return withRescue(config, (cfg) => {
      if (cfg.type === 'anthropic') return callAnthropic(cfg, messages, options ?? {});
      if (cfg.type === 'cursor') return callCursorAgent(cfg, messages, options ?? {});
      return callOpenAICompatible(cfg, messages, options ?? {});
    });
  });

  // Streaming chat: returns a runId immediately; all output arrives via
  // 'ai:chat-delta' events on the sender's webContents. Errors also arrive as
  // events (the renderer can't reject an already-resolved promise).
  ipcMain.handle('ai:chat-stream', (event, config: ProviderConfig, messages: ChatMessage[], options?: ChatOptions): { runId: string } => {
    if (!config || !config.baseUrl || !config.model) {
      throw new Error('AI provider is not configured correctly (missing base URL or model)');
    }
    const id = runId();
    const sender = event.sender;
    const controller = new AbortController();
    activeRuns.set(id, controller);

    let lastProgressAt = Date.now();
    const emit = (e: StreamEvent) => {
      lastProgressAt = Date.now(); // every emit counts as attempt progress
      if (!sender.isDestroyed()) sender.send('ai:chat-delta', e);
    };

    (async () => {
      const startTime = Date.now();
      let stalled = false;
      const watchdog = setInterval(() => {
        if (Date.now() - lastProgressAt < RESCUE_ATTEMPT_MS) return;
        stalled = true;
        controller.abort();
      }, RESCUE_TICK_MS);
      try {
        const onDelta = (text: string) => emit({ type: 'delta', runId: id, text });
        const onStatus = (text: string) => emit({ type: 'status', runId: id, text });
        emit({ type: 'status', runId: id, text: 'Connecting to ' + (config.model || 'provider') + '…' });
        const result = await withRescue(config, async (cfg) => {
          if (cfg.type === 'anthropic') return streamAnthropic(cfg, messages, options ?? {}, onDelta, controller.signal);
          if (cfg.type === 'cursor') {
            const r = await callCursorAgent(cfg, messages, options ?? {}, onStatus, controller.signal);
            emit({ type: 'delta', runId: id, text: r.content });
            return r;
          }
          return streamOpenAICompatible(cfg, messages, options ?? {}, onDelta, controller.signal);
        }, (switchedTo) => emit({ type: 'status', runId: id, text: '⚡ keyless free model → ' + switchedTo }));
        if (controller.signal.aborted) throw new Error('aborted');
        result.latency = Date.now() - startTime;
        emit({ type: 'done', runId: id, result });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Stream failed';
        emit({
          type: 'error',
          runId: id,
          message: stalled
            ? `stream stalled: no output for ${RESCUE_ATTEMPT_MS / 1000}s (attempt timed out)`
            : /aborted/i.test(message)
              ? 'Generation stopped.'
              : message,
        });
      } finally {
        clearInterval(watchdog);
        activeRuns.delete(id);
      }
    })();

    return { runId: id };
  });

  ipcMain.handle('ai:chat-abort', (_, runIdToAbort: string) => {
    const c = activeRuns.get(runIdToAbort);
    if (!c) return false;
    c.abort();
    return true;
  });

  ipcMain.handle('ai:transcribe', async (_, config: ProviderConfig, audio: { base64: string; mime?: string; name?: string }, opts?: TranscribeOptions) => {
    if (!config || !config.baseUrl) throw new Error('AI provider is not configured correctly (missing base URL)');
    return transcribeAudio(config, audio || { base64: '' }, opts);
  });

  ipcMain.handle('ai:test-connection', async (_, config: ProviderConfig): Promise<ConnectionTestResult> => {
    if (!config || !config.baseUrl) {
      return { connected: false, latency: 0, error: 'Base URL is not configured' };
    }
    try {
      return await testProviderConnection(config);
    } catch (err) {
      return {
        connected: false,
        latency: 0,
        error: err instanceof Error ? err.message : 'Connection test failed',
      };
    }
  });

  ipcMain.handle('ai:list-models', async (_, config: ProviderConfig): Promise<ModelsResult> => {
    if (!config || !config.baseUrl) {
      return { models: [], latency: 0, error: 'Base URL is not configured' };
    }
    return listProviderModels(config);
  });

  // Image generation. Failures are values, not exceptions: the renderer shows the
  // provider's exact message and the switch that fixes it.
  ipcMain.handle('ai:image', async (_, config: ProviderConfig, req: ImageRequest): Promise<ImageResult> => {
    try {
      return await generateImage(config, req || { prompt: '' });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Image generation failed' };
    }
  });

  ipcMain.handle('integrations:test', async (_, kind: string, port: number) => {
    const p = typeof port === 'number' ? port : parseInt(String(port), 10);
    if (!Number.isFinite(p) || p <= 0 || p > 65535) {
      return { connected: false, latency: 0, error: 'Invalid port number' };
    }
    return tcpPing('127.0.0.1', p);
  });
}
