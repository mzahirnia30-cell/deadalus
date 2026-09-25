import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

/**
 * SECURITY (v1.10): the renderer can only invoke channels on this allowlist.
 * Every api.* entry goes through inv(), which refuses any channel not present
 * here — a compromised renderer cannot probe IPC channels outside the app's
 * own surface. Listeners are scoped the same way (channels below).
 */
const ALLOWED_INVOKE = new Set([
  'settings:get', 'settings:save',
  'project:list', 'project:create', 'project:get', 'project:update', 'project:delete', 'file:upload',
  'ai:chat', 'ai:test-connection', 'ai:list-models', 'ai:chat-stream', 'ai:chat-abort', 'ai:transcribe',
  'ai:image', 'image:save',
  'integrations:test',
  'sys:exec', 'sys:open', 'fs:list', 'fs:read', 'fs:write', 'fs:search', 'folder:pick', 'files:pick',
  'web:search', 'web:fetch', 'web:download', 'web:archdaily',
  'mcp:call', 'mcp:list-tools', 'mcp:status', 'mcp:list-servers', 'mcp:add-server', 'mcp:remove-server', 'mcp:toggle-server', 'mcp:all-tools',
  'mcp:probe', 'mcp:probe-all', 'mcp:repair', 'mcp:start', 'mcp:stop', 'mcp:stop-all', 'mcp:chain',
  'agent:run', 'agent:status',
  'export:save', 'export:reveal',
  'system:info', 'system:openExternal',
  'opencode:detect', 'skills:list', 'skills:hub-search', 'skills:hub-install', 'skills:hub-data',
  'db:op',
  'window:control', 'window:state',
  'ui:set-zoom',
  'stt:status', 'stt:transcribe', 'stt:model:get', 'stt:model:set',
  'voice:google-status', 'voice:google-transcribe', 'voice:google-tts', 'voice:engine:get', 'voice:engine:set',
  'tts:speak', 'tts:stop', 'tts:status',
  'local:probe', 'local:chat',
  'update:check', 'update:apply', 'update:rollback',
  'devtools:toggle', 'devtools:status', 'logs:list', 'logs:clear', 'logs:write', 'logs:startup',
]);
const ALLOWED_SUBSCRIBE = new Set(['ai:chat-delta', 'tts:audio', 'window:state', 'update:progress', 'mcp:traffic']);

function inv(channel: string, ...args: unknown[]): Promise<unknown> {
  if (!ALLOWED_INVOKE.has(channel)) return Promise.reject(new Error('IPC channel not allowed: ' + channel));
  return ipcRenderer.invoke(channel, ...args);
}
function sub(channel: string, listener: (e: IpcRendererEvent, ...a: unknown[]) => void): () => void {
  if (!ALLOWED_SUBSCRIBE.has(channel)) throw new Error('IPC subscribe not allowed: ' + channel);
  ipcRenderer.on(channel, listener as never);
  return () => ipcRenderer.removeListener(channel, listener as never);
}

const api = {
  bridgeAvailable: true,
  // Settings
  getSettings: () => inv('settings:get'),
  saveSettings: (settings: unknown) => inv('settings:save', settings),

  // Projects
  listProjects: () => inv('project:list'),
  createProject: (project: unknown) => inv('project:create', project),
  getProject: (id: string) => inv('project:get', id),
  updateProject: (id: string, updates: unknown) => inv('project:update', id, updates),
  deleteProject: (id: string) => inv('project:delete', id),

   // File operations
  uploadFile: (options?: { projectId?: string; filePath?: string }) => inv('file:upload', options),

  // AI — executed in the main process (no CORS; API keys never leave the app)
  aiChat: (config: unknown, messages: unknown, options?: unknown) =>
    inv('ai:chat', config, messages, options),
  aiTestConnection: (config: unknown) => inv('ai:test-connection', config),
  aiListModels: (config: unknown) => inv('ai:list-models', config),

  // Streaming chat + abort + voice transcription
  aiChatStream: (config: unknown, messages: unknown, options?: unknown) =>
    inv('ai:chat-stream', config, messages, options),
  aiChatAbort: (runId: string) => inv('ai:chat-abort', runId),
  onChatDelta: (listener: (e: unknown) => void) => {
    const wrapped = (_: unknown, data: unknown) => listener(data);
    ipcRenderer.on('ai:chat-delta', wrapped);
    return () => ipcRenderer.removeListener('ai:chat-delta', wrapped);
  },
  aiTranscribe: (config: unknown, audio: unknown, opts?: unknown) =>
    inv('ai:transcribe', config, audio, opts),

  // Image generation + saving the bytes to disk (renders/ or Save-as)
  aiImage: (config: unknown, req: unknown) => inv('ai:image', config, req),
  imageSave: (payload: unknown) => inv('image:save', payload),

  // Integrations — real TCP connectivity checks
  testIntegration: (kind: string, port: number) =>
    inv('integrations:test', kind, port),

  // Agent machine access (permission-gated in the main process)
  sysExec: (command: string) => inv('sys:exec', command),
  sysOpen: (target: string) => inv('sys:open', target),
  fsList: (dir: string) => inv('fs:list', dir),
  fsRead: (file: string, maxBytes?: number) => inv('fs:read', file, maxBytes),
  fsWrite: (file: string, content: string) => inv('fs:write', file, content),
  fsSearch: (root: string, pattern: string) => inv('fs:search', root, pattern),
    pickFolder: () => inv('folder:pick'),
  pickFiles: () => inv('files:pick'),

  // Web access (permission-gated in the main process)
  webSearch: (query: string) => inv('web:search', query),
  webFetch: (url: string) => inv('web:fetch', url),
  webDownload: (url: string, destPath: string) => inv('web:download', url, destPath),
  webArchDaily: (url: string) => inv('web:archdaily', url),

  // MCP / Agent (honest placeholders — main process throws until implemented)
  callMCP: (server: string, tool: string, args: unknown) =>
    inv('mcp:call', server, tool, args),
  listMCPTools: (server: string) => inv('mcp:list-tools', server),
  mcpStatus: (server: string) => inv('mcp:status', server),
  // Dynamic MCP registry (v1.3)
  mcpListServers: () => inv('mcp:list-servers'),
  mcpAddServer: (def: { id: string; name?: string; command: string; args?: string[]; cwd?: string }) =>
    inv('mcp:add-server', def),
  mcpRemoveServer: (id: string) => inv('mcp:remove-server', id),
  mcpToggleServer: (id: string, enabled: boolean) => inv('mcp:toggle-server', id, enabled),
  mcpAllTools: () => inv('mcp:all-tools'),
  // MCP Mesh (v1.12) — probe a server for real, repair the fleet, start/stop a
  // single process, run a cross-server chain, and stream the JSON-RPC traffic.
  mcpProbe: (id: string) => inv('mcp:probe', id),
  mcpProbeAll: () => inv('mcp:probe-all'),
  mcpRepair: (ids?: string[]) => inv('mcp:repair', ids),
  mcpStart: (id: string) => inv('mcp:start', id),
  mcpStop: (id: string) => inv('mcp:stop', id),
  mcpStopAll: () => inv('mcp:stop-all'),
  mcpChain: (steps: unknown) => inv('mcp:chain', steps),
  onMcpTraffic: (listener: (e: unknown) => void) => {
    const wrapped = (_: unknown, data: unknown) => listener(data);
    ipcRenderer.on('mcp:traffic', wrapped);
    return () => ipcRenderer.removeListener('mcp:traffic', wrapped);
  },
  runAgent: (goal: string) => inv('agent:run', goal),
  getAgentStatus: (runId: string) => inv('agent:status', runId),

  // Export — real deliverables via native save dialog
  exportSave: (payload: { defaultFilename?: string; content: string; kind?: 'markdown' | 'json' | 'text' }) =>
    inv('export:save', payload),
  revealInFolder: (filePath: string) => inv('export:reveal', filePath),

  // System
  getSystemInfo: () => inv('system:info'),
  openExternal: (url: string) => inv('system:openExternal', url),

  // OpenCode account detection (main process reads the installed app's auth.json)
  detectOpencodeAccount: () => inv('opencode:detect'),

  // Skill catalog — main process scans .agents/skills/*/SKILL.md frontmatter
  listSkills: () => inv('skills:list'),
  // Skill/Dataset Hub (v1.12): Hugging Face as a skill + dataset library.
  hubSearch: (query: string) => inv('skills:hub-search', query),
  hubInstall: (repo: string, kind?: string) => inv('skills:hub-install', repo, kind),
  hubData: (repo: string) => inv('skills:hub-data', repo),

  // Agent database (v1.4) — durable SQLite via main process
  dbOp: (op: string, payload?: unknown) => inv('db:op', op, payload),

  // Custom title bar (v1.6) — the window is frameless, so these are the real
  // controls. `onWindowState` is the push channel the maximize glyph follows.
  windowControl: (action: 'minimize' | 'toggle-maximize' | 'toggle-fullscreen' | 'close') => inv('window:control', action),
  windowState: () => inv('window:state'),
  onWindowState: (cb: (state: { maximized: boolean; minimized: boolean; focused: boolean; fullScreen: boolean }) => void) => {
    const listener = (_e: unknown, state: { maximized: boolean; minimized: boolean; focused: boolean; fullScreen: boolean }) => cb(state);
    ipcRenderer.on('window:state', listener as never);
    return () => ipcRenderer.removeListener('window:state', listener as never);
  },

  // Interface scale (v1.7) — the Appearance font size, applied as a real page
  // zoom factor in the main process (text and layout scale, 100vh still fits).
  setUiZoom: (factor: number) => inv('ui:set-zoom', factor),

  // Voice (v1.9) — local whisper STT + the DAEDALUS voice (edge-tts, streamed).
  sttStatus: () => inv('stt:status'),
  sttTranscribe: (audio: { base64: string; mime?: string }, language?: string) =>
    inv('stt:transcribe', audio, language),
  ttsSpeak: (text: string, voice?: string) => inv('tts:speak', text, voice),
  ttsStop: () => inv('tts:stop'),
  ttsStatus: () => inv('tts:status'),
  sttModelGet: () => inv('stt:model:get'),
  sttModelSet: (id: string) => inv('stt:model:set', id),
  // Google voice (v1.13) — the optional second engine. The key is passed with the
  // call; nothing is inferred from a masked value.
  voiceEngineGet: () => inv('voice:engine:get'),
  voiceEngineSet: (id: 'local' | 'google') => inv('voice:engine:set', id),
  googleVoiceStatus: (apiKey: string) => inv('voice:google-status', apiKey),
  googleVoiceTranscribe: (audio: { base64: string; mime?: string }, apiKey: string, language?: string) =>
    inv('voice:google-transcribe', audio, apiKey, language),
  googleVoiceTts: (text: string, apiKey: string, voice?: string) => inv('voice:google-tts', text, apiKey, voice),

  // Offline co-pilot (v1.11) — is the local OpenAI-compatible server (LM Studio)
  // really there, and which models did IT report? The main process asks; the
  // renderer only shows the answer, so "no network" can never look like
  // "no co-pilot" and a fake ready is impossible.
  localProbe: (baseUrl?: string) => inv('local:probe', baseUrl),
  localChat: (baseUrl: string, messages: unknown, opts?: unknown) => inv('local:chat', baseUrl, messages, opts),
  onTtsAudio: (listener: (e: { seq: number; chunkSeq: number; b64: string }) => void) => {
    const wrapped = (_: unknown, data: unknown) => listener(data as { seq: number; chunkSeq: number; b64: string });
    ipcRenderer.on('tts:audio', wrapped);
    return () => ipcRenderer.removeListener('tts:audio', wrapped);
  },

  // Developer mode (v1.4.1) — real DevTools + the main-process log ring
  // Updates (v1.9.4) — in-place staged swap (engine: scripts/update-apply.mjs)
  updateCheck: () => inv('update:check'),
  updateApply: (force?: boolean) => inv('update:apply', force),
  updateRollback: () => inv('update:rollback'),
  onUpdateProgress: (listener: (p: { type: string; stage?: string; bytesDone?: number; bytesTotal?: number; filesDone?: number; filesTotal?: number; error?: string }) => void) => {
    const wrapped = (_e: unknown, p: Parameters<typeof listener>[0]) => listener(p);
    ipcRenderer.on('update:progress', wrapped);
    return () => ipcRenderer.removeListener('update:progress', wrapped);
  },
  devtoolsToggle: () => inv('devtools:toggle'),
  devtoolsStatus: () => inv('devtools:status'),
  logsList: () => inv('logs:list'),
  logsClear: () => inv('logs:clear'),
  logWrite: (level: string, text: string) => inv('logs:write', level, text),
  logsStartup: () => inv('logs:startup'),
};

export type ElectronAPI = typeof api;

contextBridge.exposeInMainWorld('electronAPI', api);
