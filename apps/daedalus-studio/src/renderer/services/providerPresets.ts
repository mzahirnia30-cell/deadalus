// Curated AI provider presets — all OpenAI-compatible (or Anthropic-protocol) endpoints.
// These are real, well-known base URLs. OpenCode Zen is OpenCode's official model
// gateway (OpenAI-compatible /chat/completions for its free-tier models).
//
// Anthropic preset added: native Messages API (api.anthropic.com/v1/messages) with
// x-api-key auth. Model IDs here are the BARE Anthropic model names (e.g. claude-opus-5),
// NOT the "anthropic/" prefixed form that OpenAI-compat proxies want. The main process
// callAnthropic() sends bare IDs directly to api.anthropic.com/v1/messages.
// See: https://docs.anthropic.com/en/api/messages

export interface ProviderPreset {
  key: string;
  label: string;
  type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
  baseUrl: string;
  note?: string;
  defaultModel: string;
  modelCapabilities?: string[];
  /** Models offered as one-click rows when the preset is added. */
  quickModels?: string[];
}

export const OPENCODE_FREE_MODELS = [
  'mimo-v2.5-free',
  'nemotron-3-ultra-free',
  'nemotron-3.5-lightning-free',
  'ling-3.0-flash-fin-free',
  'glm-5.3-flash',
  'deepseek-v4-flash',
  'minimax-m3',
];

// Paste-time credential recognition (see main/providerModels.ts for the table).
export const AUTO_MODEL_ID = 'auto';

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { key: 'openrouter', label: 'OpenRouter', type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', note: '500+ models across 80+ providers', defaultModel: 'openai/gpt-4o-mini' },
  { key: 'opencode', label: 'OpenCode Zen', type: 'opencode', baseUrl: 'https://opencode.ai/zen/v1', note: 'Official gateway — free models: mimo, nemotron, ling, glm-flash', defaultModel: 'mimo-v2.5-free', quickModels: OPENCODE_FREE_MODELS },
  { key: 'zai', label: 'Z.ai (GLM)', type: 'glm', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', note: 'GLM-5.x family', defaultModel: 'glm-5.3', modelCapabilities: ['TEXT', 'VISION', 'CODE', 'REASONING'] },
  { key: 'groq', label: 'Groq', type: 'openai', baseUrl: 'https://api.groq.com/openai/v1', note: 'Ultra-fast inference (Llama, Mixtral)', defaultModel: 'llama-3.3-70b-versatile' },
  { key: 'deepseek', label: 'DeepSeek', type: 'openai', baseUrl: 'https://api.deepseek.com/v1', note: 'Reasoning + chat', defaultModel: 'deepseek-chat' },
  { key: 'gemini', label: 'Google Gemini', type: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', note: 'Gemini via OpenAI-compat layer', defaultModel: 'gemini-2.0-flash' },
  { key: 'mistral', label: 'Mistral', type: 'openai', baseUrl: 'https://api.mistral.ai/v1', note: 'Mistral models', defaultModel: 'mistral-large-latest' },
  { key: 'xai', label: 'xAI (Grok)', type: 'openai', baseUrl: 'https://api.x.ai/v1', note: 'Grok 4.6 — fast planning + long agent runs', defaultModel: 'grok-4.6' },
  { key: 'together', label: 'Together AI', type: 'openai', baseUrl: 'https://api.together.xyz/v1', note: 'Hosted open models', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { key: 'fireworks', label: 'Fireworks AI', type: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', note: 'Serverless open models', defaultModel: 'accounts/fireworks/models/llama-v3p1-8b-instruct' },
  { key: 'lmstudio', label: 'LM Studio', type: 'openai', baseUrl: 'http://localhost:1234/v1', note: 'Local server (default port)', defaultModel: 'local-model' },
  { key: 'ollama', label: 'Ollama', type: 'local', baseUrl: 'http://localhost:11434/v1', note: 'Local server', defaultModel: 'qwen2.5:7b' },
  { key: 'openai', label: 'OpenAI', type: 'openai', baseUrl: 'https://api.openai.com/v1', note: 'GPT-6 Astra — flagship reasoning + design', defaultModel: 'gpt-6-astra' },
  { key: 'liara', label: 'Liara AI', type: 'openai', baseUrl: 'https://ai.liara.ir/api/6aa591bcaf5ce2e9887ed863/v1', note: 'Iranian OpenAI-compatible gateway (JWT ai_key). Paste-time detection decodes the JWT payload. Model IDs are provider-prefixed, e.g. anthropic/claude-opus-5.', defaultModel: 'anthropic/claude-opus-5', quickModels: ['anthropic/claude-opus-5', 'anthropic/claude-opus-5:online', 'anthropic/claude-sonnet-5', 'openai/gpt-6-astra', 'deepseek/deepseek-chat-v3-0324'] },
  // Model ids verified against the LIVE catalog (GET {base}/models, 2026-09-18,
  // 380 ids). Ids drift, so the list is checked by test/chat-kilo.test.mjs rather
  // than trusted: the previous hard-coded ids (x-ai/grok-4-fast:free,
  // deepseek/deepseek-chat:free, google/gemini-3-pro-preview) no longer exist and
  // answered 404 model_not_found.
  { key: 'kilo', label: 'Kilo Gateway', type: 'openai', baseUrl: 'https://api.kilo.ai/api/gateway', note: 'Kilo\'s unified gateway (OpenAI-compatible). Base URL has NO trailing /v1 — the app appends /chat/completions. Paid models need a Bearer key from your Kilo account; ids ending ":free" need NO key at all (kilo-auto/free routes to whichever free model is healthy), so the chat works before you sign in.', defaultModel: 'kilo-auto/free', quickModels: ['kilo-auto/free', 'nex-agi/nex-n2.5-mini:free', 'qwen/qwen3.8-27b:free', 'z-ai/glm-5.2:free', 'anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-5', 'openai/gpt-5.1'] },
  // TensorX. Ids are the ones this workspace has actually been running (through
  // Kilo); a working GET /v1/models replaces them automatically, so they are
  // checked by test rather than trusted. Measured 2026-09-20 from this machine:
  // api.tensorx.ai completes the TLS handshake and then answers nothing — the
  // Test connection button reports HTTP 000 / timeout verbatim, never a fake OK.
  { key: 'tensorx', label: 'TensorX', type: 'openai', baseUrl: 'https://api.tensorx.ai/v1', note: 'TensorX gateway (OpenAI-compatible). From this network the endpoint currently accepts connections and returns no response (HTTP 000, ~20 s) on /, /v1/models and /v1/chat/completions — Test connection reports the measured result instead of assuming the key is wrong.', defaultModel: 'nex-agi/nex-n2.5-pro:free', quickModels: ['nex-agi/nex-n2.5-pro:free', 'nex-agi/nex-n2.5-mini:free'] },
  { key: 'cursor', label: 'Cursor', type: 'cursor', baseUrl: 'https://api.cursor.com/v1', note: 'Cloud Agents — async, ~30-60s per reply. AUTO uses your account default model.', defaultModel: AUTO_MODEL_ID, quickModels: [AUTO_MODEL_ID, 'composer-2'] },
  { key: 'anthropic', label: 'Anthropic', type: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', note: 'Claude via native Messages API (x-api-key, not Bearer). No paste-time key detection — Anthropic keys have no stable public prefix. Opus 5 model IDs are bare (claude-opus-5), sent directly to api.anthropic.com/v1/messages.', defaultModel: 'claude-opus-5', quickModels: ['claude-opus-5', 'claude-opus-5:online'], modelCapabilities: ['TEXT', 'VISION', 'CODE', 'REASONING'] },
];

// NOTE: Cursor (crsr_ API keys) is served through the Cloud Agents API — there is
// no OpenAI-style /v1/chat/completions endpoint (open feature request below).
// The main process maps chat to POST /v1/agents + run polling; expect ~30-60s per
// reply. Model IDs come from GET /v1/models (e.g. composer-2).
// See: https://cursor.com/docs/cloud-agent/api/endpoints
