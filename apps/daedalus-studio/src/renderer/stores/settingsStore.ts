import { create } from 'zustand';

// Types
export interface AIProvider {
  id: string;
  name: string;
  type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
  apiKey?: string;
  baseUrl?: string;
  models: AIModel[];
  enabled: boolean;
}

export interface AIModel {
  id: string;
  /** API model ID sent with requests (e.g. composer-2, auto). */
  name: string;
  /** Optional human-readable label from the provider catalog (e.g. "Composer 2"). */
  displayName?: string;
  provider: string;
  type: 'text' | 'vision' | 'code' | 'embedding';
  contextLength: number;
  capabilities: string[];
  enabled: boolean;
}

export interface Integration {
  connected: boolean;
  port: number;
  lastChecked?: string;
}

export interface Appearance {
  theme: 'light' | 'dark' | 'system';
  fontSize: number;
  sidebarCollapsed: boolean;
}

// Settings interface
interface Settings {
  aiProviders: AIProvider[];
  defaultModel: string;
  integrations: {
    blender: Integration;
    revit: Integration;
  };
  appearance: Appearance;
  workspace: {
    autoSave: boolean;
    showWelcome: boolean;
  };
}

// Store interface
interface SettingsState {
  settings: Settings;
  isLoading: boolean;
  error: string | null;

  // Actions
  loadSettings: () => Promise<void>;
  saveSettings: (settings: Partial<Settings>) => Promise<void>;
  updateAppearance: (appearance: Partial<Appearance>) => Promise<void>;
  addProvider: (provider: AIProvider) => Promise<void>;
  removeProvider: (id: string) => Promise<void>;
  updateProvider: (id: string, updates: Partial<AIProvider>) => Promise<void>;
  setDefaultModel: (modelId: string) => Promise<void>;
  testConnection: (providerId: string) => Promise<{ success: boolean; error?: string }>;
  clearError: () => void;
}

// Default settings
const defaultSettings: Settings = {
  aiProviders: [],
  defaultModel: '',
  integrations: {
    blender: { connected: false, port: 9876 },
    revit: { connected: false, port: 8083 },
  },
  appearance: {
    theme: 'light',
    fontSize: 14,
    sidebarCollapsed: false,
  },
  workspace: {
    autoSave: true,
    showWelcome: true,
  },
};

// Create store
export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: defaultSettings,
  isLoading: false,
  error: null,

  loadSettings: async () => {
    set({ isLoading: true, error: null });
    try {
      const settings = await window.electronAPI.getSettings();
      set({ settings: { ...defaultSettings, ...settings }, isLoading: false });
    } catch (error) {
      set({ error: 'Failed to load settings', isLoading: false });
    }
  },

  saveSettings: async (updates) => {
    set({ isLoading: true, error: null });
    try {
      const currentSettings = get().settings;
      const newSettings = { ...currentSettings, ...updates };
      await window.electronAPI.saveSettings(newSettings);
      set({ settings: newSettings, isLoading: false });
    } catch (error) {
      set({ error: 'Failed to save settings', isLoading: false });
    }
  },

  updateAppearance: async (appearance) => {
    const currentSettings = get().settings;
    await get().saveSettings({
      appearance: { ...currentSettings.appearance, ...appearance },
    });
  },

  addProvider: async (provider) => {
    const currentSettings = get().settings;
    await get().saveSettings({
      aiProviders: [...currentSettings.aiProviders, provider],
    });
  },

  removeProvider: async (id) => {
    const currentSettings = get().settings;
    await get().saveSettings({
      aiProviders: currentSettings.aiProviders.filter((p) => p.id !== id),
    });
  },

  updateProvider: async (id, updates) => {
    const currentSettings = get().settings;
    await get().saveSettings({
      aiProviders: currentSettings.aiProviders.map((p) =>
        p.id === id ? { ...p, ...updates } : p
      ),
    });
  },

  setDefaultModel: async (modelId) => {
    await get().saveSettings({ defaultModel: modelId });
  },

  testConnection: async (providerId) => {
    const provider = get().settings.aiProviders.find((p) => p.id === providerId);
    if (!provider) {
      return { success: false, error: 'Provider not found' };
    }

    const model = (provider.models || []).find((m) => m.enabled) || (provider.models || [])[0];
    if (!model) {
      return { success: false, error: 'No model configured for this provider' };
    }

    try {
      const result = await window.electronAPI.aiTestConnection({
        type: provider.type,
        baseUrl: provider.baseUrl || defaultBaseUrl(provider.type),
        apiKey: provider.apiKey || '',
        model: model.name,
      });
      if (result.connected) {
        return { success: true };
      }
      return { success: false, error: result.error || 'Connection failed' };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Connection test failed' };
    }
  },

  clearError: () => set({ error: null }),
}));

function defaultBaseUrl(type: string): string {
  switch (type) {
    case 'openai': return 'https://api.openai.com/v1';
    case 'anthropic': return 'https://api.anthropic.com/v1';
    case 'local': return 'http://localhost:11434/v1';
    case 'glm': return 'https://open.bigmodel.cn/api/paas/v4';
  case 'opencode': return 'https://opencode.ai/zen/v1';
    case 'cursor': return 'https://api.cursor.com/v1';
  default: return 'http://localhost:11434/v1';
}
}
