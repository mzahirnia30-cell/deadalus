// Shared Electron API type declarations for the renderer
// Mirrors the API exposed by src/preload/index.ts

export interface ProviderConfig {
  type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
  baseUrl: string;
  apiKey: string;
  model: string;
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
}

export interface ChatResult {
  content: string;
  model: string;
  tokensUsed: number;
  latency: number;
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

  testIntegration: (kind: string, port: number) => Promise<ConnectionTestResult>;

  callMCP: (server: string, tool: string, args: unknown) => Promise<{ ok: boolean; text: string }>;
  listMCPTools: (server: string) => Promise<Array<{ name: string; description?: string }>>;
  mcpStatus: (server: string) => Promise<{ known: boolean; running: boolean; command?: string }>;
  runAgent: (goal: string) => Promise<never>;
  getAgentStatus: (runId: string) => Promise<{ status: string }>;

  exportSave: (payload: { defaultFilename?: string; content: string; kind?: 'markdown' | 'json' | 'text' }) => Promise<ExportResult>;
  revealInFolder: (filePath: string) => Promise<{ success: boolean }>;

  getSystemInfo: () => Promise<{
    platform: string;
    arch: string;
    electronVersion: string;
    nodeVersion: string;
  }>;
  openExternal: (url: string) => Promise<void>;

  // OpenCode account detection — reads the installed app's auth.json (main process)
  detectOpencodeAccount: () => Promise<OpencodeDetectResult>;

  // Skill catalog — main process scans .agents/skills/*/SKILL.md frontmatter
  listSkills: () => Promise<SkillInfo[]>;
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
