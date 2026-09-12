import React, { useState, useEffect, useRef } from 'react';
import { useSettingsStore } from '../stores/settingsStore';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { Input } from '../components/shared/Input';
import { useToast, ToastContainer } from '../components/shared/Toast';
import { PROVIDER_PRESETS, OPENCODE_FREE_MODELS, AUTO_MODEL_ID } from '../services/providerPresets';
import { detectProviderFromKey } from '../../main/providerModels';
import type { OpencodeDetectResult } from '../types/electron.d';
import { useTheme } from '../theme/ThemeProvider';

type SettingsSection = 
  | 'general'
  | 'appearance'
  | 'ai-models'
  | 'ai-providers'
  | 'integrations'
  | 'blender'
  | 'revit'
  | 'mcp'
  | 'advanced'
  | 'developer';

const settingsSections: { id: SettingsSection; label: string; icon: string }[] = [
  { id: 'general', label: 'General', icon: '⚙️' },
  { id: 'appearance', label: 'Appearance', icon: '🎨' },
  { id: 'ai-models', label: 'AI Models', icon: '🤖' },
  { id: 'ai-providers', label: 'AI Providers', icon: '🔑' },
  { id: 'integrations', label: 'Integrations', icon: '🔌' },
  { id: 'blender', label: 'Blender', icon: '🧊' },
  { id: 'revit', label: 'Revit', icon: '🏗️' },
  { id: 'mcp', label: 'MCP Servers', icon: '📡' },
  { id: 'advanced', label: 'Advanced', icon: '⚡' },
  { id: 'developer', label: 'Developer', icon: '💻' },
];

export function Settings() {
  const { settings, isLoading, loadSettings, saveSettings, updateAppearance } = useSettingsStore();
  const { toast, toasts, removeToast } = useToast();
  const [activeSection, setActiveSection] = useState<SettingsSection>('general');

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (updates: any) => {
    try {
      await saveSettings(updates);
      toast.success('Settings saved');
    } catch (error) {
      toast.error('Failed to save settings');
    }
  };

  const handleResetSettings = async () => {
    try {
      await window.electronAPI.saveSettings({
        aiProviders: [],
        defaultModel: '',
        integrations: {
          blender: { connected: false, port: 9876 },
          revit: { connected: false, port: 8083 },
        },
        appearance: { theme: 'light', fontSize: 14, sidebarCollapsed: false },
        workspace: { autoSave: true, showWelcome: true },
      });
      await loadSettings();
      toast.success('All settings were reset');
    } catch {
      toast.error('Failed to reset settings');
    }
  };

  return (
    <div className="flex h-full">
      {/* Settings sidebar */}
      <div className="w-64 bg-surface-50 border-r border-surface-200 p-4">
        <h2 className="text-lg font-semibold text-surface-900 mb-4">Settings</h2>
        <nav className="space-y-1">
          {settingsSections.map((section) => (
            <button
              key={section.id}
              onClick={() => setActiveSection(section.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeSection === section.id
                  ? 'bg-primary-500 text-white'
                  : 'text-surface-600 hover:bg-surface-200'
              }`}
            >
              <span>{section.icon}</span>
              <span>{section.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Settings content */}
      <div className="flex-1 overflow-auto p-6">
        {activeSection === 'general' && (
          <GeneralSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'appearance' && (
          <AppearanceSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'ai-models' && (
          <AIModelsSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'ai-providers' && (
          <AIProvidersSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'integrations' && (
          <IntegrationsSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'blender' && (
          <BlenderSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'revit' && (
          <RevitSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'mcp' && (
          <MCPSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'advanced' && (
          <AdvancedSettings onReset={handleResetSettings} />
        )}
        {activeSection === 'developer' && (
          <DeveloperSettings onNotify={(m) => toast.info(m)} />
        )}
      </div>

      {/* Toast notifications */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// General Settings
function GeneralSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">General</h3>
        <p className="text-sm text-surface-500">Configure general application settings</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-surface-900">Auto-save</p>
                <p className="text-sm text-surface-500">Automatically save changes</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={settings.workspace?.autoSave ?? true}
                  onChange={(e) => onSave({ workspace: { ...settings.workspace, autoSave: e.target.checked } })}
                />
                <div className="w-11 h-6 bg-surface-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-50 after:border-surface-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-500"></div>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-surface-900">Show welcome screen</p>
                <p className="text-sm text-surface-500">Display welcome screen on startup</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={settings.workspace?.showWelcome ?? true}
                  onChange={(e) => onSave({ workspace: { ...settings.workspace, showWelcome: e.target.checked } })}
                />
                <div className="w-11 h-6 bg-surface-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-50 after:border-surface-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-500"></div>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Appearance Settings
function AppearanceSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  const { applied } = useTheme();
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Appearance</h3>
        <p className="text-sm text-surface-500">Customize the look and feel</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Theme <span className="text-xs font-normal text-surface-400">(applied: {applied})</span>
              </label>
              <div className="flex gap-3">
                {(['light', 'dark', 'system'] as const).map((theme) => (
                  <button
                    key={theme}
                    onClick={() => onSave({ appearance: { ...settings.appearance, theme } })}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      settings.appearance?.theme === theme
                        ? 'bg-primary-500 text-white'
                        : 'bg-surface-200 text-surface-700 hover:bg-surface-300'
                    }`}
                  >
                    {theme.charAt(0).toUpperCase() + theme.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Font Size: {settings.appearance?.fontSize ?? 14}px
              </label>
              <input
                type="range"
                min="12"
                max="18"
                value={settings.appearance?.fontSize ?? 14}
                onChange={(e) => onSave({ appearance: { ...settings.appearance, fontSize: parseInt(e.target.value) } })}
                className="w-full"
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// AI Models Settings
function AIModelsSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">AI Models</h3>
        <p className="text-sm text-surface-500">Configure default AI models</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Default Model</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-surface-500 mb-4">
            Select the default model for AI operations
          </p>
          <select
            className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
            value={settings.defaultModel || ''}
            onChange={(e) => onSave({ defaultModel: e.target.value })}
          >
            <option value="">No model selected</option>
            {settings.aiProviders?.map((provider: any) =>
              provider.models?.map((model: any) => (
                <option key={model.id} value={model.id}>
                  {provider.name} - {model.displayName || model.name}
                </option>
              ))
            )}
          </select>
        </CardContent>
      </Card>
    </div>
  );
}

// AI Providers Settings
function AIProvidersSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; error?: string; testing?: boolean }>>({});
  const [newProvider, setNewProvider] = useState({
    name: '',
    type: 'openai' as 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor',
    apiKey: '',
    baseUrl: '',
  });
  // Instant credential recognition: a recognizable key prefix (crsr_…) decides
  // type/name/baseUrl the moment it is pasted - no dropdown hunting.
  const detection = detectProviderFromKey(newProvider.apiKey);
  const applyDetection = () => {
    if (!detection) return;
    setNewProvider((p) => ({
      ...p,
      type: detection.type,
      name: detection.name,
      baseUrl: detection.baseUrl || '',
    }));
  };
  // Auto-apply once per distinct detection; manual edits still win.
  const appliedKey = useRef('');
  useEffect(() => {
    if (detection && appliedKey.current !== newProvider.apiKey.trim()) {
      applyDetection();
      appliedKey.current = newProvider.apiKey.trim();
    }
  }, [detection]);

  const handleTestProvider = async (providerId: string) => {
    setTestResults((prev) => ({ ...prev, [providerId]: { success: false, testing: true } }));
    try {
      const result = await window.electronAPI.aiTestConnection(providerConfigFor(settings, providerId));
      setTestResults((prev) => ({
        ...prev,
        [providerId]: result.connected
          ? { success: true }
          : { success: false, error: result.error || 'Connection failed' },
      }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [providerId]: { success: false, error: err instanceof Error ? err.message : 'Test failed' },
      }));
    }
  };

  const handleAddModel = (providerId: string, modelName: string) => {
    if (!modelName.trim()) return;
    const providers = (settings.aiProviders || []).map((p: any) =>
      p.id === providerId
        ? {
            ...p,
            models: [
              ...(p.models || []),
              { id: Date.now().toString(36), name: modelName.trim(), enabled: true },
            ],
          }
        : p
    );
    onSave({ aiProviders: providers });
  };

  const handleRemoveModel = (providerId: string, modelId: string) => {
    const providers = (settings.aiProviders || []).map((p: any) =>
      p.id === providerId
        ? { ...p, models: (p.models || []).filter((m: any) => m.id !== modelId) }
        : p
    );
    onSave({ aiProviders: providers });
  };

  const handleAddProvider = () => {
    if (!newProvider.name.trim()) return;
    
    const provider = {
      id: Date.now().toString(36),
      ...newProvider,
      models: [],
      enabled: true,
    };

    onSave({ aiProviders: [...(settings.aiProviders || []), provider] });
    setIsAddingProvider(false);
    setNewProvider({ name: '', type: 'openai', apiKey: '', baseUrl: '' });
  };

  // Live model discovery: one fetch button per provider card.
  const [fetchingModels, setFetchingModels] = useState<Record<string, boolean>>({});
  const [fetchResults, setFetchResults] = useState<Record<string, string>>({});

  const handleFetchModels = async (providerId: string) => {
    setFetchingModels((prev) => ({ ...prev, [providerId]: true }));
    setFetchResults((prev) => ({ ...prev, [providerId]: '' }));
    try {
      const cfg = providerConfigFor(settings, providerId);
      const result = await window.electronAPI.aiListModels(cfg);
      if (result.error) {
        setFetchResults((prev) => ({ ...prev, [providerId]: 'Error: ' + result.error }));
        return;
      }
      if (!result.models.length) {
        setFetchResults((prev) => ({ ...prev, [providerId]: 'The provider returned no models.' }));
        return;
      }
      const providers = (settings.aiProviders || []).map((p: any) =>
        p.id === providerId
          ? {
              ...p,
              models: result.models.map((m, i) => ({
                id: p.id + '-' + m.id,
                name: m.id,
                displayName: m.displayName,
                enabled: true,
              })),
            }
          : p
      );
      onSave({ aiProviders: providers });
      setFetchResults((prev) => ({ ...prev, [providerId]: result.models.length + ' models fetched in ' + result.latency + 'ms' }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Fetch failed';
      setFetchResults((prev) => ({ ...prev, [providerId]: 'Error: ' + message }));
    } finally {
      setFetchingModels((prev) => ({ ...prev, [providerId]: false }));
    }
  };

  const [showPresets, setShowPresets] = useState(false);
  const [opencodeDetect, setOpencodeDetect] = useState<OpencodeDetectResult | null>(null);
  const [detecting, setDetecting] = useState(false);

  const handleDetectOpencode = async () => {
    setDetecting(true);
    setOpencodeDetect(null);
    try {
      const result = await window.electronAPI.detectOpencodeAccount();
      setOpencodeDetect(result);
      if (result.found && result.apiKey) {
        // Ensure an OpenCode Zen provider exists, fill the key, test for real.
        const providers = [...(settings.aiProviders || [])];
        const idx = providers.findIndex((p: any) => p.type === 'opencode');
        const filled = {
          id: idx >= 0 ? providers[idx].id : Date.now().toString(36),
          name: 'OpenCode Zen',
          type: 'opencode' as const,
          apiKey: result.apiKey,
          baseUrl: 'https://opencode.ai/zen/v1',
          models: idx >= 0 && providers[idx].models?.length ? providers[idx].models : OPENCODE_FREE_MODELS.map((m, i) => ({ id: 'oc-free-' + i, name: m, enabled: true })),
          enabled: true,
        };
        if (idx >= 0) providers[idx] = { ...providers[idx], ...filled };
        else providers.push(filled);
        onSave({ aiProviders: providers });
      }
    } catch (err) {
      setOpencodeDetect({ found: false, error: err instanceof Error ? err.message : 'Detection failed' });
    } finally {
      setDetecting(false);
    }
  };

  const addPreset = (preset: (typeof PROVIDER_PRESETS)[number]) => {
    const exists = (settings.aiProviders || []).some((p: any) => p.name === preset.label);
    if (exists) return;
    const provider = {
      id: Date.now().toString(36),
      name: preset.label,
      type: preset.type,
      apiKey: '',
      baseUrl: preset.baseUrl,
      models: [
        ...(preset.quickModels || [preset.defaultModel]).map((m, i) => ({
          id: Date.now().toString(36) + '-' + i,
          name: m,
          enabled: true,
          capabilities: [],
        })),
      ],
      enabled: true,
    };
    onSave({ aiProviders: [...(settings.aiProviders || []), provider] });
    setShowPresets(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-surface-900 mb-2">AI Providers</h3>
          <p className="text-sm text-surface-500">Configure AI model providers</p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Button variant="secondary" onClick={() => setShowPresets((v) => !v)}>
              {showPresets ? 'Close presets' : 'Add from presets ▾'}
            </Button>
            {showPresets && (
              <div className="absolute right-0 top-full mt-2 z-20 w-64 max-h-80 overflow-auto bg-surface-50 border border-surface-200 rounded-lg shadow-lg py-1">
                {PROVIDER_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    onClick={() => addPreset(preset)}
                    className="w-full text-left px-3 py-2 hover:bg-surface-100 text-sm"
                  >
                    <span className="font-medium text-surface-900">{preset.label}</span>
                    <span className="block text-xs text-surface-400 mt-0.5">{preset.note || preset.baseUrl}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button onClick={() => setIsAddingProvider(true)}>
            Add Provider
          </Button>
        </div>
      </div>

      {settings.aiProviders?.length === 0 && (
        <Card>
          <CardContent>
            <p className="text-center text-surface-500 py-8">
              No AI providers configured. Add a provider to get started.
            </p>
          </CardContent>
        </Card>
      )}

      {settings.aiProviders?.map((provider: any) => {
        const testResult = testResults[provider.id];
        return (
          <Card key={provider.id}>
            <CardHeader
              actions={
                <div className="flex items-center gap-2 shrink-0">
                  {provider.type === 'opencode' && (
                    <Button variant="ghost" size="sm" loading={detecting} onClick={handleDetectOpencode}>
                      Detect Account
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={fetchingModels[provider.id]}
                    onClick={() => handleFetchModels(provider.id)}
                  >
                    Fetch Models
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={testResult?.testing}
                    onClick={() => handleTestProvider(provider.id)}
                  >
                    Test Connection
                  </Button>
                </div>
              }
            >
              <CardTitle>{provider.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {provider.type === 'opencode' && opencodeDetect && (
                  <div className={
                    'p-2 rounded text-sm border ' +
                    (opencodeDetect.found
                      ? 'bg-success/5 border-success/25 text-surface-600'
                      : 'bg-warning/10 border-warning/25 text-surface-600')
                  }>
                    {opencodeDetect.found
                      ? 'Account detected from ' + opencodeDetect.source + ' — key filled and encrypted at rest.'
                      : (opencodeDetect.error || 'No account found.')}
                    <a className="block text-primary-600 hover:underline mt-1" href="https://opencode.ai/zen" onClick={(e) => { e.preventDefault(); window.electronAPI.openExternal?.('https://opencode.ai/zen'); }}>
                      opencode.ai/zen →
                    </a>
                  </div>
                )}
                {fetchResults[provider.id] && (
                  <div
                    className={
                      'p-2 rounded text-sm border ' +
                      (fetchResults[provider.id].startsWith('Error:')
                        ? 'bg-error/5 border-error/25 text-error'
                        : 'bg-success/5 border-success/25 text-surface-600')
                    }
                  >
                    {fetchResults[provider.id]}
                  </div>
                )}
                <p className="text-sm text-surface-600">
                  <span className="font-medium">Type:</span> {provider.type}
                </p>
                <p className="text-sm text-surface-600">
                  <span className="font-medium">Base URL:</span> {provider.baseUrl || defaultBaseUrl(provider.type)}
                </p>
                <p className="text-sm text-surface-600">
                  <span className="font-medium">API Key:</span> {provider.apiKey ? '•••••••• (encrypted at rest)' : 'Not set'}
                </p>

                {testResult?.success && (
                  <div className="flex items-center gap-2 p-2 bg-success/5 border border-success/25 rounded text-sm text-surface-600">
                    <span className="w-2 h-2 rounded-full bg-success" />
                    Connected
                  </div>
                )}
                {testResult && !testResult.success && !testResult.testing && (
                  <div className="p-2 bg-error/5 border border-error/25 rounded text-sm text-error">
                    {testResult.error}
                  </div>
                )}

                <ModelManager
                  provider={provider}
                  onAdd={(name) => handleAddModel(provider.id, name)}
                  onRemove={(modelId) => handleRemoveModel(provider.id, modelId)}
                />
              </div>
            </CardContent>
          </Card>
        );
      })}

      {/* Add provider dialog */}
      {isAddingProvider && (
        <Card>
          <CardHeader>
            <CardTitle>Add New Provider</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <Input
                label="Provider Name"
                placeholder="e.g., OpenAI, Anthropic, Local"
                value={newProvider.name}
                onChange={(e) => setNewProvider({ ...newProvider, name: e.target.value })}
              />
              <div>
                <label className="block text-sm font-medium text-surface-700 mb-1">Type</label>
                <select
                  className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                  value={newProvider.type}
                  onChange={(e) => setNewProvider({ ...newProvider, type: e.target.value as any })}
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="local">Local</option>
                  <option value="custom">Custom</option>
                  <option value="glm">Z.ai (GLM)</option>
                  <option value="opencode">OpenCode Zen</option>
                  <option value="cursor">Cursor (Cloud Agents)</option>
                </select>
              </div>
              <Input
                label="API Key"
                type="password"
                placeholder="Enter API key"
                value={newProvider.apiKey}
                onChange={(e) => setNewProvider({ ...newProvider, apiKey: e.target.value })}
              />
              <p className="text-xs text-surface-500 -mt-2">
                Encrypted at rest (OS key store) before saving - never stored or logged in plain text.
              </p>
              {detection && (
                <div className="p-2 rounded text-sm border bg-primary-50 border-primary-200 text-primary-700">
                  {detection.hint}
                </div>
              )}
              <Input
                label="Base URL (optional)"
                placeholder="https://api.openai.com/v1"
                value={newProvider.baseUrl}
                onChange={(e) => setNewProvider({ ...newProvider, baseUrl: e.target.value })}
              />
              <div className="flex gap-3">
                <Button variant="ghost" onClick={() => setIsAddingProvider(false)}>
                  Cancel
                </Button>
                <Button onClick={handleAddProvider}>Add Provider</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// Integrations Settings
function IntegrationsSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Integrations</h3>
        <p className="text-sm text-surface-500">Connect with external tools</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Connected Services</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-surface-200 rounded-lg flex items-center justify-center">
                  <span>🧩</span>
                </div>
                <div>
                  <p className="font-medium text-surface-900">Blender</p>
                  <p className="text-sm text-surface-500">3D modeling and rendering</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${settings.integrations?.blender?.connected ? 'bg-success' : 'bg-surface-300'}`} />
                <span className="text-sm text-surface-500">
                  {settings.integrations?.blender?.connected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-surface-200 rounded-lg flex items-center justify-center">
                  <span>🏗️</span>
                </div>
                <div>
                  <p className="font-medium text-surface-900">Revit</p>
                  <p className="text-sm text-surface-500">BIM software</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${settings.integrations?.revit?.connected ? 'bg-success' : 'bg-surface-300'}`} />
                <span className="text-sm text-surface-500">
                  {settings.integrations?.revit?.connected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Blender Settings
function BlenderSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Blender Integration</h3>
        <p className="text-sm text-surface-500">Configure Blender connection</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <Input
              label="Blender Port"
              type="number"
              placeholder="9876"
              value={settings.integrations?.blender?.port || 9876}
              onChange={(e) =>
                onSave({
                  integrations: {
                    ...settings.integrations,
                    blender: { ...settings.integrations?.blender, port: parseInt(e.target.value) },
                  },
                })
              }
              helpText="Default port for Blender MCP server"
            />
            <IntegrationTestButton kind="blender" port={settings.integrations?.blender?.port || 9876} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Revit Settings
function RevitSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Revit Integration</h3>
        <p className="text-sm text-surface-500">Configure Revit connection</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <Input
              label="Revit Port"
              type="number"
              placeholder="8083"
              value={settings.integrations?.revit?.port || 8083}
              onChange={(e) =>
                onSave({
                  integrations: {
                    ...settings.integrations,
                    revit: { ...settings.integrations?.revit, port: parseInt(e.target.value) },
                  },
                })
              }
              helpText="Default port for Revit MCP server"
            />
            <IntegrationTestButton kind="revit" port={settings.integrations?.revit?.port || 8083} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// MCP Settings
function MCPSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  const mcpServers = [
    { name: 'architecture-mcp', status: 'available', tools: 14 },
    { name: 'revit-mcp', status: 'available', tools: 26 },
    { name: 'ml-systems-mcp', status: 'available', tools: 7 },
    { name: 'scale-aware-mcp', status: 'available', tools: 2 },
    { name: '3d-gen-mcp', status: 'available', tools: 2 },
    { name: 'ue-bridge-mcp', status: 'available', tools: 2 },
    { name: 'mcp-eyes-8k', status: 'available', tools: 4 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">MCP Servers</h3>
        <p className="text-sm text-surface-500">Model Context Protocol servers</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-3">
            {mcpServers.map((server) => (
              <div key={server.name} className="flex items-center justify-between p-3 bg-surface-50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-surface-200 rounded-lg flex items-center justify-center">
                    <span className="text-xs font-mono">📡</span>
                  </div>
                  <div>
                    <p className="font-medium text-surface-900 font-mono text-sm">{server.name}</p>
                    <p className="text-xs text-surface-500">{server.tools} tools</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-surface-300" />
                  <span className="text-sm text-surface-500">{server.status}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Advanced Settings
function AdvancedSettings({ onReset }: { onReset: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Advanced</h3>
        <p className="text-sm text-surface-500">Advanced configuration options</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <div className="p-4 bg-warning/10 border border-warning/20 rounded-lg">
              <p className="text-sm font-medium text-warning">Warning</p>
              <p className="text-sm text-surface-600 mt-1">
                Resetting clears all providers, models, and preferences on disk. Projects are not touched.
              </p>
            </div>
            {!confirming ? (
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Reset All Settings
              </Button>
            ) : (
              <div className="flex gap-3 items-center">
                <Button variant="danger" onClick={onReset}>
                  Yes, reset everything
                </Button>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Developer Settings
function DeveloperSettings({ onNotify }: { onNotify: (message: string) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Developer</h3>
        <p className="text-sm text-surface-500">Developer tools and information</p>
      </div>

      <Card>
        <CardContent>
          <div className="space-y-4">
            <div className="p-4 bg-surface-100 rounded-lg">
              <p className="text-sm font-medium text-surface-700 mb-2">System Information</p>
              <div className="space-y-1 text-sm text-surface-600 font-mono">
                <p>Platform: {navigator.platform}</p>
                <p>User Agent: {navigator.userAgent.slice(0, 50)}...</p>
              </div>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                try {
                  if (typeof (window as unknown as { require?: unknown }).require === 'function') {
                    onNotify('DevTools: press Ctrl+Shift+I in a dev build.');
                  } else {
                    onNotify('DevTools are only available when running from source (npm run dev).');
                  }
                } catch {
                  onNotify('DevTools are not available in this build.');
                }
              }}
            >
              Open DevTools
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


function providerConfigFor(settings: any, providerId: string) {
  const provider = (settings.aiProviders || []).find((p: any) => p.id === providerId);
  if (!provider) throw new Error('Provider not found');
  const model = (provider.models || []).find((m: any) => m.enabled) || (provider.models || [])[0];
  return {
    type: provider.type,
    baseUrl: provider.baseUrl || defaultBaseUrl(provider.type),
    apiKey: provider.apiKey || '',
    model: model ? model.name : '',
  };
}

function defaultBaseUrl(type: string): string {
  switch (type) {
    case 'openai': return 'https://api.openai.com/v1';
    case 'anthropic': return 'https://api.anthropic.com/v1';
    case 'local': return 'http://localhost:11434/v1';
    case 'glm': return 'https://open.bigmodel.cn/api/paas/v4';
    default: return 'http://localhost:11434/v1';
  }
}

function IntegrationTestButton({ kind, port }: { kind: string; port: number }) {
  const [result, setResult] = useState<{ connected: boolean; latency: number; error?: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const handleTest = async () => {
    setTesting(true);
    setResult(null);
    try {
      const res = await window.electronAPI.testIntegration(kind, port);
      setResult(res);
    } catch (err) {
      setResult({ connected: false, latency: 0, error: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button variant="secondary" loading={testing} onClick={handleTest}>
        Test Connection
      </Button>
      {result && (
        <div
          className={
            'p-2 rounded text-sm border ' +
            (result.connected
              ? 'bg-success/5 border-success/25 text-surface-600'
              : 'bg-error/5 border-error/25 text-error')
          }
        >
          {result.connected
            ? 'Connected - port ' + port + ' is reachable (' + result.latency + 'ms)'
            : 'Not reachable: ' + (result.error || 'no response on port ' + port)}
        </div>
      )}
    </div>
  );
}

function ModelManager({ provider, onAdd, onRemove }: {
  provider: { models?: Array<{ id: string; name: string; enabled: boolean }> };
  onAdd: (name: string) => void;
  onRemove: (modelId: string) => void;
}) {
  const [newModel, setNewModel] = useState('');

  return (
    <div className="pt-2 border-t border-surface-200">
      <p className="text-sm font-medium text-surface-700 mb-2">Models</p>
      {(provider.models || []).length === 0 && (
        <p className="text-xs text-surface-400 mb-2">No models added yet.</p>
      )}
      <div className="space-y-1 mb-2">
        {(provider.models || []).map((model: any) => (
          <div key={model.id} className="flex items-center justify-between px-2 py-1.5 bg-surface-50 rounded text-sm">
            <span className="min-w-0">
              <span className="text-surface-800">{model.displayName || model.name}</span>
              {model.displayName && model.displayName !== model.name && (
                <span className="ml-2 text-xs font-mono text-surface-400">{model.name}</span>
              )}
            </span>
            <button
              className="text-xs text-error hover:underline"
              onClick={() => onRemove(model.id)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 px-2 py-1.5 bg-surface-50 border border-surface-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          placeholder="e.g. gpt-4o-mini or qwen2.5:7b"
          value={newModel}
          onChange={(e) => setNewModel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onAdd(newModel);
              setNewModel('');
            }
          }}
        />
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            onAdd(newModel);
            setNewModel('');
          }}
          disabled={!newModel.trim()}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
