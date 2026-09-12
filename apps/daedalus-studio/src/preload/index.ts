import { contextBridge, ipcRenderer } from 'electron';

const api = {
  bridgeAvailable: true,
  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: unknown) => ipcRenderer.invoke('settings:save', settings),

  // Projects
  listProjects: () => ipcRenderer.invoke('project:list'),
  createProject: (project: unknown) => ipcRenderer.invoke('project:create', project),
  getProject: (id: string) => ipcRenderer.invoke('project:get', id),
  updateProject: (id: string, updates: unknown) => ipcRenderer.invoke('project:update', id, updates),
  deleteProject: (id: string) => ipcRenderer.invoke('project:delete', id),

  // File operations
  uploadFile: (options?: { projectId?: string }) => ipcRenderer.invoke('file:upload', options),

  // AI — executed in the main process (no CORS; API keys never leave the app)
  aiChat: (config: unknown, messages: unknown, options?: unknown) =>
    ipcRenderer.invoke('ai:chat', config, messages, options),
  aiTestConnection: (config: unknown) => ipcRenderer.invoke('ai:test-connection', config),
  aiListModels: (config: unknown) => ipcRenderer.invoke('ai:list-models', config),

  // Integrations — real TCP connectivity checks
  testIntegration: (kind: string, port: number) =>
    ipcRenderer.invoke('integrations:test', kind, port),

  // MCP / Agent (honest placeholders — main process throws until implemented)
  callMCP: (server: string, tool: string, args: unknown) =>
    ipcRenderer.invoke('mcp:call', server, tool, args),
  listMCPTools: (server: string) => ipcRenderer.invoke('mcp:list-tools', server),
  mcpStatus: (server: string) => ipcRenderer.invoke('mcp:status', server),
  runAgent: (goal: string) => ipcRenderer.invoke('agent:run', goal),
  getAgentStatus: (runId: string) => ipcRenderer.invoke('agent:status', runId),

  // Export — real deliverables via native save dialog
  exportSave: (payload: { defaultFilename?: string; content: string; kind?: 'markdown' | 'json' | 'text' }) =>
    ipcRenderer.invoke('export:save', payload),
  revealInFolder: (filePath: string) => ipcRenderer.invoke('export:reveal', filePath),

  // System
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),

  // OpenCode account detection (main process reads the installed app's auth.json)
  detectOpencodeAccount: () => ipcRenderer.invoke('opencode:detect'),

  // Skill catalog — main process scans .agents/skills/*/SKILL.md frontmatter
  listSkills: () => ipcRenderer.invoke('skills:list'),
};

export type ElectronAPI = typeof api;

contextBridge.exposeInMainWorld('electronAPI', api);
