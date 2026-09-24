import { create } from 'zustand';
// One base-URL table for the whole app (the copy that used to live here had
// already drifted from this one).
import { defaultBaseUrl } from '../services/aiService';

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
  /** Material skin (see services/themes.ts SKINS) — surface, not hue.
   *  Legacy ids ('nothing') are normalized on read. */
  skin?: 'matte' | 'glass' | 'graphite';
  /** Nav glyph drawing style (see components/shared/osGlyphs.tsx).
   *  Legacy ids ('nothing' | 'mac' | 'ios') are normalized on read. */
  iconSet?: 'draft' | 'round' | 'solid';
  /** Interface density. */
  density?: 'comfort' | 'compact' | 'narrow';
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
    /** Where generated images are written (renders/). Empty = ask every time. */
    outputDir?: string;
  };
}

// Store interface
interface SettingsState {
  settings: Settings;
  isLoading: boolean;
  error: string | null;

  // Actions
  loadSettings: () => Promise<void>;
  /** `providerWipe: true` marks an intentional delete of the last provider; main
   *  refuses an empty provider list without it (see main/settingsMerge.ts). */
  saveSettings: (settings: Partial<Settings> & { providerWipe?: boolean }) => Promise<void>;
  updateAppearance: (appearance: Partial<Appearance>) => Promise<void>;
  setOutputDir: (dir: string) => Promise<void>;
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
    outputDir: '',
  },
};

// A save must never write a store that has not been hydrated yet. Changing the
// theme, the density or a font size before `loadSettings()` resolved used to merge
// into the DEFAULTS and persist an empty `aiProviders` — which silently deleted the
// user's API providers (and with them, the chat's ability to answer at all).
// Every write therefore merges over a fresh read of what is on disk.
async function mergeOverDisk(inMemory: Settings): Promise<Settings> {
  try {
    const disk = await window.electronAPI.getSettings();
    // Disk wins for everything not explicitly overridden, because in-memory may
    // still hold pre-hydration defaults. `saveSettings` applies the caller's
    // own updates on top of this result.
    return { ...defaultSettings, ...(disk as Partial<Settings>) };
  } catch {
    return inMemory; // no bridge (browser preview): keep in-memory behaviour
  }
}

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
      const newSettings = { ...(await mergeOverDisk(get().settings)), ...updates };
      await window.electronAPI.saveSettings(newSettings);
      set({ settings: newSettings, isLoading: false });
    } catch (error) {
      set({ error: 'Failed to save settings', isLoading: false });
    }
  },

  updateAppearance: async (appearance) => {
    const base = await mergeOverDisk(get().settings);
    await get().saveSettings({ appearance: { ...base.appearance, ...appearance } });
  },

  /** Output folder for generated images. Merges over disk like every other write,
   *  so it can never resurrect the pre-hydration defaults. */
  setOutputDir: async (dir) => {
    const base = await mergeOverDisk(get().settings);
    await get().saveSettings({ workspace: { ...base.workspace, outputDir: dir } });
  },

  addProvider: async (provider) => {
    const base = await mergeOverDisk(get().settings);
    await get().saveSettings({ aiProviders: [...base.aiProviders, provider] });
  },

  removeProvider: async (id) => {
    const base = await mergeOverDisk(get().settings);
    const aiProviders = base.aiProviders.filter((p) => p.id !== id);
    // An empty list is only meaningful as a deliberate act; main refuses it
    // otherwise so a stale store can never look like "the user deleted everything".
    await get().saveSettings({ aiProviders, providerWipe: aiProviders.length === 0 });
  },

  updateProvider: async (id, updates) => {
    const base = await mergeOverDisk(get().settings);
    await get().saveSettings({
      aiProviders: base.aiProviders.map((p) => (p.id === id ? { ...p, ...updates } : p)),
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
