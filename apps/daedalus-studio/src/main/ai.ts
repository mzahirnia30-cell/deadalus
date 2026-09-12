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
}export interface ChatResult {
  content: string;
  model: string;  tokensUsed: number;
  latency: number;
  // Present on Cursor turns: lets the UI show the agent run URL / progress.
  cursorAgentId?: string;
  cursorRunId?: string;
}

export interface ConnectionTestResult {
  connected: boolean;
  latency: number;
  detail?: string;
  error?: string;
}

const DEFAULT_TIMEOUT = 120000;

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '...' : text;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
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


async function callOpenAICompatible(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions
): Promise<ChatResult> {
  const startTime = Date.now();
  const endpoint = normalizeBaseUrl(config.baseUrl) + '/chat/completions';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = 'Bearer ' + config.apiKey;

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 4096,
    }),
  }, DEFAULT_TIMEOUT);

  if (!response.ok) {
    const body = await response.text();
    throw new Error('Provider error ' + response.status + ': ' + truncate(body, 500));
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
    model?: string;
  };
  const choice = data.choices && data.choices[0];
  const content = (choice && choice.message && choice.message.content) || '';
  const tokensUsed = (data.usage && data.usage.total_tokens) || 0;
  return { content, model: data.model || config.model, tokensUsed, latency: Date.now() - startTime };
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
 */
async function callCursorAgent(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions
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
  }, 30000);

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

  // Poll the run until terminal (FINISHED carries the final assistant text).
  const deadline = Date.now() + CURSOR_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(CURSOR_POLL_MS);
    const pollRes = await fetchWithTimeout(
      base + '/agents/' + encodeURIComponent(agentId) + '/runs/' + encodeURIComponent(runId),
      { headers: { Authorization: 'Bearer ' + config.apiKey } },
      15000
  );
    if (!pollRes.ok) {
      // A single transient poll failure shouldn't kill a 10-minute run.
      if (pollRes.status >= 500 || pollRes.status === 429) continue;
      const body = await pollRes.text();
      throw new Error('Cursor run poll failed ' + pollRes.status + ': ' + truncate(body, 300));
    }
    const run = (await pollRes.json()) as CursorRun;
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
  options: ChatOptions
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
      max_tokens: options.maxTokens ?? 4096,
      temperature: options.temperature ?? 0.7,
      ...(systemText ? { system: systemText } : {}),
      messages: apiMessages,
    }),
  }, DEFAULT_TIMEOUT);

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

export function registerAIHandlers(): void {
  ipcMain.handle('ai:chat', async (_, config: ProviderConfig, messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult> => {
    if (!config || !config.baseUrl || !config.model) {
      throw new Error('AI provider is not configured correctly (missing base URL or model)');
    }
    if (config.type === 'anthropic') return callAnthropic(config, messages, options ?? {});
    if (config.type === 'cursor') return callCursorAgent(config, messages, options ?? {});
    return callOpenAICompatible(config, messages, options ?? {});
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

  ipcMain.handle('integrations:test', async (_, kind: string, port: number) => {
    const p = typeof port === 'number' ? port : parseInt(String(port), 10);
    if (!Number.isFinite(p) || p <= 0 || p > 65535) {
      return { connected: false, latency: 0, error: 'Invalid port number' };
    }
    return tcpPing('127.0.0.1', p);
  });
}
