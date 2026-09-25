// Shared Electron API type declarations for the renderer
// Mirrors the API exposed by src/preload/index.ts

export interface ProviderConfig {
  type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** Offline co-pilot probe result (v1.11) — mirrors main/localAI.LocalProbeResult. */
export interface LocalProbeShape {
  ok: boolean;
  baseUrl: string;
  models: string[];
  model: string | null;
  error?: string;
  hint?: string;
  ms: number;
  /** Every address that was tried before the answer (multi-port probe). */
  attempts?: Array<{ baseUrl: string; error?: string }>;
}

// Skill catalog entry from the main-process SKILL.md frontmatter scan.
export interface SkillInfo {
  name: string;
  description: string;
  path: string;
}

// Skill-usage entries persisted in settings for the /growth self-view.
export interface SkillUsageEvent {
  skill?: string;
  at: string;
  kind: 'listed' | 'invoked' | 'command';
  command?: string;
}

export interface TextPart { type: 'text'; text: string }
export interface ImagePart { type: 'image_url'; image_url: { url: string } }
export type MessageContent = string | Array<TextPart | ImagePart>;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: MessageContent;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  /** Models tried in order when the configured one returns no text (see main/ai.ts). */
  fallbackModels?: string[];
}

export interface ChatResult {
  content: string;
  model: string;
  tokensUsed: number;
  latency: number;
  /** Present when the provider rejected the saved model and the app healed it. */
  healedFrom?: string;
  allowedModels?: string[];
}

// Live stream events pushed from the main process over 'ai:chat-delta'.
export interface StreamEvent {
  type: 'status' | 'delta' | 'done' | 'error';
  runId: string;
  text?: string;
  message?: string;
  result?: ChatResult;
}

// Custom title bar (v1.6) — the window is frameless, so the renderer drives it.
export interface WindowStateShape {
  maximized: boolean;
  minimized: boolean;
  focused: boolean;
  fullScreen: boolean;
}

export interface Unsubscribe {
  (): void;
}

export interface ConnectionTestResult {
  connected: boolean;
  latency: number;
  detail?: string;
  error?: string;
}

// Live model catalog fetched from a provider (ai:list-models).
export interface ProviderModel {
  id: string;
  displayName?: string;
}
export interface ProviderModelsResult {
  models: ProviderModel[];
  latency: number;
  error?: string;
}

export interface UploadedFile {
  name: string;
  path: string;
  size: number;
}

export interface ExportResult {
  saved: boolean;
  path?: string;
  error?: string;
  canceled?: boolean;
  bytes?: number;
}

// ---- Image generation (v1.8) ------------------------------------------------
export interface ImageRequest {
  prompt: string;
  model?: string;
  /** Reference images (data URLs) that condition the generation. */
  refs?: string[];
  aspect?: string;
}

export interface ImageResult {
  ok: boolean;
  dataUrl?: string;
  model?: string;
  /** Decoded byte length — proof that real pixels came back. */
  bytes?: number;
  error?: string;
  /** Provider refused for lack of credentials: point at Settings → Providers. */
  needsAuth?: boolean;
  tried?: string[];
}

export interface ContextSource {
  id: string;
  type: string;
  label: string;
  content: string;
  at: string;
  weight?: number;
}

export interface ContextBudget {
  limit: number;
  reserve: number;
  maxMessages: number;
  maxToolBytes: number;
}

export interface TokenUsage {
  input: number;
  output: number;
  cached: number;
  tool: number;
  total: number;
}

// ---- MCP Mesh (v1.12) ----------------------------------------------------
/** One server, measured: its real command, its real tools, its real stderr. */
export interface McpProbe {
  id: string;
  builtin: boolean;
  enabled: boolean;
  running: boolean;
  command: string;
  args: string[];
  cwd: string | null;
  ok: boolean;
  tools: string[];
  ms: number;
  error?: string;
  stderrTail: string[];
}

export type McpChainExtract = 'text' | 'json' | 'lines' | 'first-line';

/** A cross-server step. `args` values may bind to earlier results:
 *  `{{prev.text}}`, `{{prev.json.levels[0].id}}`, `{{steps[0].text}}`. */
export interface McpChainStep {
  server: string;
  tool: string;
  args?: Record<string, unknown>;
  extract?: McpChainExtract;
}

export interface McpChainStepResult {
  index: number;
  server: string;
  tool: string;
  ok: boolean;
  ms: number;
  text: string;
  json?: unknown;
  error?: string;
}

export interface McpChainReport {
  ok: boolean;
  steps: McpChainStepResult[];
  ms: number;
  error?: string;
}

export interface McpTrafficEvent {
  at: string;
  server: string;
  dir: 'in' | 'out' | 'exit';
  method?: string;
  ok?: boolean;
  ms?: number;
  detail?: string;
}

export interface ElectronAPI {
  bridgeAvailable: boolean;
  getSettings: () => Promise<Record<string, unknown>>;
  saveSettings: (settings: unknown) => Promise<{ success: boolean }>;

  listProjects: () => Promise<unknown[]>;
  createProject: (project: unknown) => Promise<Record<string, unknown>>;
  getProject: (id: string) => Promise<Record<string, unknown> | null>;
  updateProject: (id: string, updates: unknown) => Promise<Record<string, unknown> | null>;
  deleteProject: (id: string) => Promise<{ success: boolean; error?: string }>;

  uploadFile: (options?: { projectId?: string }) => Promise<{ canceled?: boolean; files?: UploadedFile[]; error?: string }>;

  aiChat: (config: ProviderConfig, messages: ChatMessage[], options?: ChatOptions) => Promise<ChatResult>;
  aiTestConnection: (config: ProviderConfig) => Promise<ConnectionTestResult>;
  aiListModels: (config: ProviderConfig) => Promise<ProviderModelsResult>;

  // Streaming chat + abort + voice transcription
  aiChatStream: (config: ProviderConfig, messages: ChatMessage[], options?: ChatOptions) => Promise<{ runId: string }>;
  aiChatAbort: (runId: string) => Promise<boolean>;
  onChatDelta: (listener: (event: StreamEvent) => void) => Unsubscribe;
  aiTranscribe: (config: ProviderConfig, audio: { base64: string; mime?: string; name?: string }, opts?: { language?: string; model?: string }) => Promise<{ text: string; model: string }>;

  // Image generation + disk write for the produced PNG
  aiImage: (config: ProviderConfig, req: ImageRequest) => Promise<ImageResult>;
  imageSave: (payload: { dataUrl: string; defaultFilename?: string; dir?: string }) => Promise<ExportResult>;

  testIntegration: (kind: string, port: number) => Promise<ConnectionTestResult>;

  // Agent machine access (permission-gated in the main process)
  sysExec: (command: string) => Promise<{ ok: boolean; ran?: boolean; code?: number; stdout?: string; stderr?: string; reason?: string }>;
  sysOpen: (target: string) => Promise<{ ok: boolean; opened?: string; reason?: string }>;
  fsList: (dir: string) => Promise<{ ok: boolean; items?: Array<{ name: string; dir: boolean; size?: number }>; reason?: string }>;
  fsRead: (file: string, maxBytes?: number) => Promise<{ ok: boolean; content?: string; bytes?: number; truncated?: boolean; reason?: string }>;
  fsWrite: (file: string, content: string) => Promise<{ ok: boolean; path?: string; bytes?: number; reason?: string }>;
    fsSearch: (root: string, pattern: string) => Promise<{ ok: boolean; matches?: Array<{ path: string; dir: boolean; size?: number }>; reason?: string }>;
  pickFolder: () => Promise<{ canceled: boolean; folder?: string }>;
  pickFiles: () => Promise<string[]>;
  uploadFile: (options?: { projectId?: string; filePath?: string }) => Promise<{ files?: UploadedFile[]; canceled?: boolean; error?: string }>;
  pickFiles: () => Promise<{ canceled: boolean; files?: string[] }>;

  // Web access (permission-gated in the main process)
  webSearch: (query: string) => Promise<{ ok: boolean; results?: Array<{ title: string; url: string; snippet: string }>; reason?: string }>;
  webFetch: (url: string) => Promise<{ ok: boolean; url?: string; title?: string; contentType?: string; bytes?: number; truncated?: boolean; text?: string; reason?: string }>;
  webDownload: (url: string, destPath: string) => Promise<{ ok: boolean; path?: string; bytes?: number; contentType?: string; reason?: string }>;
  webArchDaily: (url: string) => Promise<{ ok: boolean; url?: string; title?: string; architects?: string; location?: string; year?: string; body?: string; textBody?: string; imageUrls?: string[]; truncated?: boolean; reason?: string }>;

  callMCP: (server: string, tool: string, args: unknown) => Promise<{ ok: boolean; text: string }>;
  listMCPTools: (server: string) => Promise<Array<{ name: string; description?: string }>>;
  mcpStatus: (server: string) => Promise<{ known: boolean; running: boolean; command?: string; stderrTail?: string[] }>;
  // Dynamic MCP registry (v1.3)
  mcpListServers: () => Promise<Array<{ id: string; name: string; builtin: boolean; enabled: boolean; command: string; args: string[]; cwd: string | null; running: boolean; toolCount: number | null; stderrTail?: string[] }>>;
  mcpAddServer: (def: { id: string; name?: string; command: string; args?: string[]; cwd?: string }) => Promise<{ ok: boolean; id: string }>;
  mcpRemoveServer: (id: string) => Promise<{ ok: boolean; id: string; disabled?: boolean }>;
  mcpToggleServer: (id: string, enabled: boolean) => Promise<{ ok: boolean; id: string; enabled: boolean }>;
  mcpAllTools: () => Promise<Array<{ server: string; name: string; description?: string }>>;
  /** MCP Mesh (v1.12): real probe, fleet repair, process control, chains, traffic. */
  mcpProbe?: (id: string) => Promise<McpProbe>;
  mcpProbeAll?: () => Promise<McpProbe[]>;
  mcpRepair?: (ids?: string[]) => Promise<{ enabled: string[]; skipped: Array<{ id: string; reason: string }>; at: string }>;
  mcpStart?: (id: string) => Promise<{ ok: boolean; id: string; running: boolean }>;
  mcpStop?: (id: string) => Promise<{ ok: boolean; id: string; running: boolean }>;
  mcpStopAll?: () => Promise<{ ok: boolean }>;
  mcpChain?: (steps: McpChainStep[]) => Promise<McpChainReport>;
  onMcpTraffic?: (listener: (e: McpTrafficEvent) => void) => () => void;
  runAgent: (goal: string) => Promise<never>;
  getAgentStatus: (runId: string) => Promise<{ status: string }>;

  exportSave: (payload: { defaultFilename?: string; content: string; kind?: 'markdown' | 'json' | 'text' }) => Promise<ExportResult>;
  revealInFolder: (filePath: string) => Promise<{ success: boolean }>;

  getSystemInfo: () => Promise<{
    platform: string;
    arch: string;
    electronVersion: string;
    nodeVersion: string;
    appVersion: string;
    isDev: boolean;
  }>;
  openExternal: (url: string) => Promise<void>;

  // OpenCode account detection — reads the installed app's auth.json (main process)
  detectOpencodeAccount: () => Promise<OpencodeDetectResult>;

  // Skill catalog — main process scans .agents/skills/*/SKILL.md frontmatter
  listSkills: () => Promise<SkillInfo[]>;
  /** Skill/Dataset Hub (v1.12): Hugging Face search/install/pull via the main process. */
  hubSearch?: (query: string) => Promise<{ hits: Array<{ repo: string; kind: string; downloads?: number; lastModified?: string; hasSkill?: boolean }>; error?: string }>;
  hubInstall?: (repo: string, kind?: string) => Promise<{ ok: boolean; dir?: string; written?: string[]; skipped?: Array<{ path: string; reason: string }>; error?: string; hint?: string; totalBytes?: number }>;
  hubData?: (repo: string) => Promise<{ ok: boolean; dir?: string; written?: string[]; skipped?: Array<{ path: string; reason: string }>; error?: string; hint?: string; totalBytes?: number }>;

  // Agent database (v1.4) — durable SQLite via main process
  dbOp: (op: string, payload?: unknown) => Promise<{ ok: boolean; data?: unknown; error?: string }>;

  // Developer mode (v1.4.1) — real DevTools + the main-process log ring
  devtoolsToggle: () => Promise<{ open: boolean; supported: boolean }>;

  // Custom title bar (v1.6)
  windowControl: (action: 'minimize' | 'toggle-maximize' | 'toggle-fullscreen' | 'close') => Promise<{ ok: boolean; reason?: string; state: WindowStateShape }>;
  windowState: () => Promise<WindowStateShape>;
  onWindowState: (cb: (state: WindowStateShape) => void) => Unsubscribe;
  devtoolsStatus: () => Promise<{ open: boolean; supported: boolean }>;
  /** Interface scale — applied as an Electron page-zoom factor; returns the applied factor. */
  setUiZoom?: (factor: number) => Promise<number>;
  logsList: () => Promise<Array<{ at: string; level: string; text: string; source?: string }>>;
  logsClear: () => Promise<{ success: boolean }>;
  logWrite: (level: string, text: string) => Promise<{ success: boolean }>;
  /** Startup crash log written next to settings.json (empty when clean). */
  logsStartup: () => Promise<{ exists: boolean; path: string; text: string }>;

  // Voice (v1.9) — local whisper STT + the DAEDALUS voice (edge-tts, streamed)
  sttStatus?: () => Promise<{ state: string; device: string | null; model: string; python?: string; error?: string; vad?: string; vadModel?: string; vadError?: string }>;
  sttTranscribe?: (audio: { base64: string; mime?: string }, language?: string) => Promise<SttResultShape>;
  ttsSpeak?: (text: string, voice?: string) => Promise<{ ok: boolean; chunks?: number; error?: string; voice?: string }>;
  ttsStop?: () => Promise<{ ok: boolean }>;
  ttsStatus?: () => Promise<{ ok: boolean; voiceFa: string; voiceEn: string }>;
  sttModelGet?: () => Promise<{ model: string; models: Array<{ id: string; label: string; note: string }> }>;
  sttModelSet?: (id: string) => Promise<{ ok: boolean; model?: string; error?: string }>;
  /** Voice engine (v1.13): 'local' = whisper + edge-tts, 'google' = Gemini STT/TTS. */
  voiceEngineGet?: () => Promise<{ engine: 'local' | 'google'; engines: Array<{ id: string; label: string; note: string }> }>;
  voiceEngineSet?: (id: 'local' | 'google') => Promise<{ ok: boolean; engine?: string; error?: string }>;
  googleVoiceStatus?: (apiKey: string) => Promise<{
    ok: boolean; configured: boolean; keyShape: boolean;
    stt: { model: string; available: boolean };
    tts: Array<{ model: string; available: boolean }>;
    models?: number; status?: number; error?: string;
  }>;
  googleVoiceTranscribe?: (audio: { base64: string; mime?: string }, apiKey: string, language?: string) => Promise<{
    ok: boolean; text?: string; model?: string; ms?: number; status?: number; error?: string;
  }>;
  googleVoiceTts?: (text: string, apiKey: string, voice?: string) => Promise<{
    ok: boolean; audioB64?: string; mime?: string; model?: string; voice?: string; ms?: number; status?: number; error?: string;
  }>;
  onTtsAudio?: (listener: (e: { seq: number; chunkSeq: number; b64: string }) => void) => Unsubscribe;

  // Offline co-pilot (v1.11) — probe LM Studio / any local OpenAI-compatible
  // server from the main process. The answer is exactly what the server replied.
  localProbe?: (baseUrl?: string) => Promise<LocalProbeShape>;
  /** The relay's inner turn: the local model formulates what the main API sees (v1.12). */
  localChat?: (baseUrl: string, messages: Array<{ role: string; content: string }>, opts?: { model?: string; maxTokens?: number }) =>
    Promise<{ ok: boolean; text?: string; model?: string; error?: string; hint?: string; ms: number }>;

  // Updates (v1.9.4) — in-place staged-swap engine (scripts/update-apply.mjs)
  updateCheck?: () => Promise<UpdatesCheckShape>;
  updateApply?: (force?: boolean) => Promise<{ ok: boolean; restarting?: boolean; error?: string }>;
  updateRollback?: () => Promise<{ ok: boolean; restarting?: boolean; error?: string }>;
  onUpdateProgress?: (cb: (p: { type: string; stage?: string; bytesDone?: number; bytesTotal?: number; filesDone?: number; filesTotal?: number; error?: string }) => void) => Unsubscribe;
}

export interface UpdatesCheckShape {
  ok: boolean;
  installed: string | null;
  installedVia: string;
  running?: string;
  latest: string | null;
  updateAvailable: boolean;
  notes: string | null;
  installer: string | null;
  builtAt: string | null;
  sourceDir: string | null;
  history: string[];
  distReleaseDir: string | null;
  engine?: string;
  zombies: Array<{ key: string; displayName: string | null; uninstallString: string | null }>;
  error?: string;
}

export interface SttResultShape {
  ok: boolean;
  text?: string;
  language?: string;
  duration_s?: number;
  stage?: string;
  error?: string;
}

// Agent permission switches — persisted in settings.agentPermissions.
export interface AgentPermissions {
  autopilot: boolean; // deterministic design engine first on design briefs
  folders: boolean;   // read/write inside granted project folders
  web: boolean;       // web search / fetch / download / ArchDaily
  computer: boolean;  // shell + open + full filesystem (THE consent switch)
  revit: boolean;     // execute plans in the live Revit bridge
  memory: boolean;    // agent may auto-save memories
  rawThinking: boolean; // untruncated tool data in the thinking panel
  mcpServers: boolean; // may call tools on every enabled MCP server
  images: boolean;     // may generate images with the provider's image models
  truth: boolean;      // Veritas honesty contract enforced on every agent turn
}

export interface OpencodeDetectResult {
  found: boolean;
  source?: string;
  apiKey?: string;
  accounts?: string[];
  error?: string;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};
