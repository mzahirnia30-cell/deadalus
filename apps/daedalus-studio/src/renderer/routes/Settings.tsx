import React, { useState, useEffect, useRef } from 'react';
import { useSettingsStore } from '../stores/settingsStore';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { Input } from '../components/shared/Input';
import { useToast, ToastContainer } from '../components/shared/Toast';
import { PROVIDER_PRESETS, OPENCODE_FREE_MODELS } from '../services/providerPresets';
import type { ProviderPreset } from '../services/providerPresets';
import { defaultBaseUrl } from '../services/aiService';
import { detectProviderFromKey } from '../../main/providerModels';
import type { OpencodeDetectResult, UpdatesCheckShape, LocalProbeShape } from '../types/electron.d';
import { probeOfflineCopilot, resetOfflineCopilotCache, LOCAL_COPILOT_BASE, type LocalCopilotSettings } from '../services/offlineCopilot';
import { useTheme } from '../theme/ThemeProvider';
import { THEME_PACKS, SKINS, applySkin, normalizeSkin, type SkinId } from '../services/themes';
import { ICON_SETS, Glyph, normalizeIconSet, type IconSetId } from '../components/shared/osGlyphs';
import { setVoiceEngine, loadVoiceEngine } from '../services/voice';

type SettingsSection = 
  | 'general'
  | 'appearance'
  | 'voice'
  | 'offline'
  | 'ai-models'
  | 'ai-providers'
  | 'integrations'
  | 'blender'
  | 'revit'
  | 'mcp'
  | 'advanced'
  | 'developer'
  | 'updates';

const settingsSections: { id: SettingsSection; label: string; icon: string }[] = [
  { id: 'general', label: 'General', icon: '⚙️' },
  { id: 'updates', label: 'Updates', icon: '🔄' },
  { id: 'appearance', label: 'Appearance', icon: '🎨' },
  { id: 'voice', label: 'Voice', icon: '🎙️' },
  { id: 'offline', label: 'Offline Co-pilot', icon: '💻' },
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
        {activeSection === 'updates' && <UpdatesSettings />}
        {activeSection === 'appearance' && (
          <AppearanceSettings settings={settings} onSave={handleSave} />
        )}
        {activeSection === 'voice' && <VoiceSettings />}
        {activeSection === 'offline' && <OfflineCopilotSettings />}
        {activeSection === 'ai-models' && (
          <AIModelsSettings
            settings={settings}
            onSave={handleSave}
            onManageProviders={() => setActiveSection('ai-providers')}
          />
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

// ---------------------------------------------------------------------------
// Shared provider helpers — pure settings transforms used by both the AI
// Models and AI Providers pages. Deleting or disabling a provider/model must
// never leave settings.defaultModel pointing at something unusable.
// ---------------------------------------------------------------------------

interface ModelLike {
  id: string;
  name: string;
  displayName?: string;
  enabled?: boolean;
}

interface ProviderLike {
  id: string;
  name: string;
  type: string;
  apiKey?: string;
  baseUrl?: string;
  enabled?: boolean;
  models?: ModelLike[];
}

function findProvider(settings: any, providerId: string): ProviderLike | undefined {
  return (settings.aiProviders || []).find((p: any) => p.id === providerId);
}

function findDefaultModelInfo(settings: any): { provider: ProviderLike; model: ModelLike } | null {
  const dm = settings?.defaultModel;
  if (!dm) return null;
  for (const p of settings.aiProviders || []) {
    const m = (p.models || []).find((m: any) => m.id === dm);
    if (m) return { provider: p, model: m };
  }
  return null;
}

function deleteProviderFrom(settings: any, providerId: string) {
  const provider = findProvider(settings, providerId);
  const updates: Record<string, unknown> = {
    aiProviders: (settings.aiProviders || []).filter((p: any) => p.id !== providerId),
  };
  if (provider && settings.defaultModel && (provider.models || []).some((m: any) => m.id === settings.defaultModel)) {
    updates.defaultModel = ''; // a deleted provider's default must not dangle
  }
  return updates;
}

function setProviderEnabled(settings: any, providerId: string, enabled: boolean) {
  const updates: Record<string, unknown> = {
    aiProviders: (settings.aiProviders || []).map((p: any) =>
      p.id === providerId ? { ...p, enabled } : p
    ),
  };
  const provider = findProvider(settings, providerId);
  if (!enabled && provider && settings.defaultModel && (provider.models || []).some((m: any) => m.id === settings.defaultModel)) {
    updates.defaultModel = ''; // a disabled provider cannot serve the default model
  }
  return updates;
}

function setModelEnabled(settings: any, providerId: string, modelId: string, enabled: boolean) {
  const updates: Record<string, unknown> = {
    aiProviders: (settings.aiProviders || []).map((p: any) =>
      p.id === providerId
        ? { ...p, models: (p.models || []).map((m: any) => (m.id === modelId ? { ...m, enabled } : m)) }
        : p
    ),
  };
  if (!enabled && settings.defaultModel === modelId) updates.defaultModel = '';
  return updates;
}

function removeModelFrom(settings: any, providerId: string, modelId: string) {
  const updates: Record<string, unknown> = {
    aiProviders: (settings.aiProviders || []).map((p: any) =>
      p.id === providerId
        ? { ...p, models: (p.models || []).filter((m: any) => m.id !== modelId) }
        : p
    ),
  };
  if (settings.defaultModel === modelId) updates.defaultModel = '';
  return updates;
}

// Build a full provider record from a preset (OpenCode Zen one-click, presets grid).
function presetToProvider(preset: ProviderPreset) {
  const id = Date.now().toString(36);
  return {
    id,
    name: preset.label,
    type: preset.type,
    apiKey: '',
    baseUrl: preset.baseUrl,
    models: (preset.quickModels || [preset.defaultModel]).map((m, i) => ({
      id: id + '-' + i,
      name: m,
      enabled: true,
      capabilities: [] as string[],
    })),
    enabled: true,
  };
}

// Small peer-style toggle matching the General settings switches.
function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="relative inline-flex items-center cursor-pointer" title={label}>
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="w-11 h-6 bg-surface-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-50 after:border-surface-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-primary-500"></div>
    </label>
  );
}

// Two-step delete: first click arms, second click (within 4s) confirms.
function DeleteButton({ onConfirm, label = 'Delete', confirmLabel = 'Confirm delete' }: { onConfirm: () => void; label?: string; confirmLabel?: string }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);
  return confirming ? (
    <Button variant="danger" size="sm" onClick={onConfirm}>
      {confirmLabel}
    </Button>
  ) : (
    <Button variant="ghost" size="sm" className="text-error hover:bg-error/10" onClick={() => setConfirming(true)}>
      {label}
    </Button>
  );
}

// General Settings
// Updates (v1.9.4) — installed vs the dist-release/latest.json ledger, one-click
// staged apply (worker swaps after this app exits), repair/re-apply, rollback and
// a report-only notice about legacy uninstall entries. Honest states only: no
// ledger → "no ledger found", not a fake green check.
function UpdatesSettings() {
  const [info, setInfo] = useState<UpdatesCheckShape | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ stage?: string; bytesDone?: number; bytesTotal?: number } | null>(null);
  const [error, setError] = useState('');

  const refresh = async () => {
    try {
      setError('');
      const r = (await window.electronAPI.updateCheck?.()) ?? null;
      setInfo(r);
      if (r && !r.ok && r.error) setError(r.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void refresh();
    const un = window.electronAPI.onUpdateProgress?.((p) => setProgress(p));
    return () => {
      un?.();
    };
  }, []);

  const apply = async (force: boolean) => {
    setBusy(true);
    setError('');
    try {
      const r = await window.electronAPI.updateApply?.(force);
      if (r && !r.ok) {
        setError(r.error || 'apply failed');
        setBusy(false);
      } // ok → the worker is taking over; the app restarts itself
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const rollback = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await window.electronAPI.updateRollback?.();
      if (r && !r.ok) {
        setError(r.error || 'rollback failed');
        setBusy(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const pct =
    progress && progress.bytesTotal
      ? Math.min(100, Math.round(((progress.bytesDone || 0) / progress.bytesTotal) * 100))
      : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Updates</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-surface-500">Installed</span>
            <span className="font-medium">
              {info?.running || info?.installed || '…'}
              {info?.installedVia ? ` (${info.installedVia})` : ''}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-surface-500">Latest published</span>
            <span className="font-medium">{info === null ? '…' : info.latest || 'no ledger found'}</span>
          </div>
          {info?.updateAvailable && info.builtAt && (
            <div className="text-xs text-surface-400">
              Published {new Date(info.builtAt).toLocaleString()}
              {info.installer ? ` · ${info.installer}` : ''}
            </div>
          )}
          {info?.notes && (
            <pre className="text-xs whitespace-pre-wrap text-surface-500 bg-surface-50 rounded p-2">{info.notes}</pre>
          )}
          {info?.distReleaseDir && (
            <div className="text-xs text-surface-400 break-all">Ledger: {info.distReleaseDir}</div>
          )}
          {pct !== null && (
            <div className="space-y-1">
              <div className="h-1.5 bg-surface-200 rounded overflow-hidden">
                <div className="h-full bg-primary-500" style={{ width: `${pct}%` }} />
              </div>
              <div className="text-xs text-surface-400">
                Staging {pct}% · {((progress?.bytesDone || 0) / (1024 * 1024)).toFixed(0)} /{' '}
                {((progress?.bytesTotal || 0) / (1024 * 1024)).toFixed(0)} MB
              </div>
            </div>
          )}
          {progress?.stage === 'restarting' && (
            <div className="text-xs text-primary-600">Restarting into the new version…</div>
          )}
          {error && <div className="text-xs text-red-500">{error}</div>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void apply(false)} disabled={busy || !info?.updateAvailable}>
              {info?.updateAvailable && info.latest ? `Update to ${info.latest}` : 'Up to date'}
            </Button>
            <Button onClick={() => void apply(true)} disabled={busy}>
              Repair / re-apply
            </Button>
            <Button onClick={() => void rollback()} disabled={busy}>
              Roll back
            </Button>
          </div>
          {info?.history?.length ? (
            <div className="flex flex-wrap gap-1 pt-1">
              {info.history.map((v) => (
                <span
                  key={v}
                  className={`text-[11px] px-1.5 py-0.5 rounded ${
                    v === info.latest ? 'bg-primary-100 text-primary-700' : 'bg-surface-100 text-surface-500'
                  }`}
                >
                  {v}
                </span>
              ))}
            </div>
          ) : null}
          {info?.zombies && info.zombies.length > 0 && (
            <div className="text-xs text-amber-600">
              {info.zombies.length} legacy install entry{info.zombies.length > 1 ? 's' : ''} from an older layout kept for
              safety (not touched by updates): {info.zombies.map((z) => z.key.split('\\').pop()).join(', ')}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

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
                <div className="w-11 h-6 bg-surface-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-50 after:border-surface-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-primary-500"></div>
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
                <div className="w-11 h-6 bg-surface-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface-50 after:border-surface-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-transform peer-checked:bg-primary-500"></div>
              </label>
            </div>

            {/* Where generated images land. Empty = ask with a Save-as dialog. */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium text-surface-900">Output folder for renders</p>
                <p className="text-sm text-surface-500">
                  Generated images are written here (as <code>renders/</code> filenames). Leave empty to choose a location with Save-as each time.
                </p>
                {settings.workspace?.outputDir
                  ? <p className="mt-1 text-xs text-primary-600 break-all">{settings.workspace.outputDir}</p>
                  : <p className="mt-1 text-xs text-surface-400">No folder set — the app will ask.</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-surface-300 px-3 py-1.5 text-sm text-surface-700 hover:border-primary-400"
                  onClick={async () => {
                    try {
                      const res = await window.electronAPI.pickFolder();
                      if (res?.canceled || !res.folder) return;
                      onSave({ workspace: { ...settings.workspace, outputDir: res.folder } });
                    } catch { /* browser preview: no picker */ }
                  }}
                >Choose folder</button>
                {settings.workspace?.outputDir
                  ? <button type="button" className="text-sm text-surface-500 hover:text-error"
                      onClick={() => onSave({ workspace: { ...settings.workspace, outputDir: '' } })}>Clear</button>
                  : null}
              </div>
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
                max="20"
                value={settings.appearance?.fontSize ?? 14}
                onChange={(e) => onSave({ appearance: { ...settings.appearance, fontSize: parseInt(e.target.value) } })}
                className="w-full"
              />
            </div>

            {/* Surface (material) — applies instantly, no reload needed. */}
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Surface <span className="text-xs font-normal text-surface-400">— the material the UI is made of</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SKINS.map((s) => {
                  const on = normalizeSkin(settings.appearance?.skin) === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => {
                        applySkin(s.id);
                        onSave({ appearance: { ...settings.appearance, skin: s.id as SkinId } });
                      }}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors duration-150 ${on ? 'border-primary-400 ring-2 ring-primary-200 bg-surface-50' : 'border-surface-200 hover:border-surface-300 hover:bg-surface-50'}`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-[5px] border border-black/10 shrink-0"
                          style={{
                            background: s.id === 'matte' ? 'var(--surface-100)'
                              : s.id === 'glass' ? 'linear-gradient(135deg, rgba(255,255,255,.6), rgba(120,120,140,.28))'
                                : 'linear-gradient(135deg, var(--surface-300), var(--surface-400))',
                          }}
                        />
                        <span className="text-sm font-medium text-surface-800">{s.name}</span>
                        <span className="text-xs text-surface-400">{s.nameFa}</span>
                      </span>
                      <span className="block text-[11px] text-surface-400 mt-1">{s.note}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Icon set — the rail glyphs, drawn three ways. */}
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Icon set <span className="text-xs font-normal text-surface-400">— how rail glyphs are drawn</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {ICON_SETS.map((s) => {
                  const on = normalizeIconSet(settings.appearance?.iconSet) === s.id;
                  return (
                    <button
                      key={s.id}
                      onClick={() => onSave({ appearance: { ...settings.appearance, iconSet: s.id as IconSetId } })}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors duration-150 ${on ? 'border-primary-400 ring-2 ring-primary-200 bg-surface-50' : 'border-surface-200 hover:border-surface-300 hover:bg-surface-50'}`}
                    >
                      <span className="flex items-center gap-2 text-surface-800">
                        <Glyph name="dashboard" setId={s.id} />
                        <Glyph name="chat" setId={s.id} />
                        <Glyph name="data" setId={s.id} />
                        <span className="text-sm font-medium ml-1">{s.name}</span>
                      </span>
                      <span className="block text-[11px] text-surface-400 mt-1">{s.note}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Interface density
              </label>
              <div className="inline-flex items-center gap-1 rounded-xl border border-surface-200 p-1">
                {(['comfort', 'compact', 'narrow'] as const).map((d) => {
                  const on = (settings.appearance?.density || 'comfort') === d;
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        document.documentElement.setAttribute('data-density', d);
                        onSave({ appearance: { ...settings.appearance, density: d } });
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs capitalize transition-colors duration-150 ${on ? 'bg-surface-900 text-surface-50' : 'text-surface-500 hover:bg-surface-100'}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">
                Texture pack <span className="text-xs font-normal text-surface-400">— pattern + ramp, combines with any surface</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {THEME_PACKS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => onSave({ appearance: { ...settings.appearance, themeId: t.id } })}
                    className={`rounded-xl border p-2 text-left transition-colors duration-150 ${
                      (settings.appearance?.themeId || 'aurora') === t.id
                        ? 'border-primary-400 ring-2 ring-primary-200'
                        : 'border-surface-200 hover:border-surface-300'
                    }`}
                  >
                    <div className="flex gap-1 mb-1.5">
                      {t.swatch.map((c: string, i: number) => (
                        <span key={i} className="w-4 h-4 rounded-full border border-black/10" style={{ background: c }} />
                      ))}
                    </div>
                    <div className="text-[11px] font-medium text-surface-800">{t.nameFa}</div>
                    <div className="text-[10px] text-surface-400">{t.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-surface-700 mb-2">Chat text size</label>
              <div className="flex gap-2">
                {(['sm', 'md', 'lg', 'xl'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => onSave({ appearance: { ...settings.appearance, chatFontSize: s } })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      (settings.appearance?.chatFontSize || 'md') === s
                        ? 'bg-primary-500 text-white border-primary-500'
                        : 'bg-surface-100 text-surface-600 border-surface-300 hover:border-primary-300'
                    }`}
                  >
                    {s === 'sm' ? 'A- · 12px' : s === 'md' ? 'A · 14px' : s === 'lg' ? 'A+ · 16px' : 'A++ · 18px'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// AI Models Settings — default model picker + a provider roster with
// enable/disable and delete, so both pages can fully manage providers.

function VoiceRelaySettings() {
  const [enabled, setEnabled] = useState(false);
  const [probe, setProbe] = useState<LocalProbeShape | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const api = window.electronAPI as unknown as {
    getSettings?: () => Promise<Record<string, unknown>>;
    saveSettings?: (s: Record<string, unknown>) => Promise<unknown>;
  };

  useEffect(() => {
    void (async () => {
      try {
        const s = await api.getSettings?.();
        setEnabled(((s?.voiceRelay as { enabled?: boolean } | undefined)?.enabled) === true);
      } catch { /* default off — direct sends until the user opts in */ }
      setBusy(true);
      try { setProbe(await probeOfflineCopilot({ force: true })); } finally { setBusy(false); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    const next = !enabled;
    setEnabled(next);
    try {
      const raw = (await api.getSettings?.()) || {};
      await api.saveSettings?.({ ...raw, voiceRelay: { enabled: next } });
      toast.success(next
        ? 'Relay روشن — ویس با مدل لوکال فرموله می‌شود و API اصلی با همان حرف می‌زند'
        : 'Relay خاموش — رونویسی مستقیم می‌رود (صادقانه، بدون فریم محلی)');
    } catch { toast.error('ذخیره تنظیم ناموفق بود'); }
  };

  return (
    <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
      <div className="font-medium text-surface-900 mb-2">🔁 فضای تعامل ویس ↔ API (Relay)</div>
      <p className="text-[0.85em] text-surface-600 mb-3">
        با روشن بودن این گزینه، رونویسی صدا اول به <b>مدل لوکال</b> می‌رود (فرموله‌سازی) و پیامِ
        خروجی با خط فرستنده‌ی <code>[DAEDALUS-Local · مدل]</code> به API اصلی می‌رسد — یعنی API اصلی
        با خود مدل لوکال حرف می‌زند. اگر مدل لوکال در دسترس نباشد، پیام <b>مستقیم</b> می‌رود و
        دلیلش نمایش داده می‌شود؛ هرگز بی‌خبر رد نمی‌شود.
      </p>
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => void toggle()}
          className={'px-3 py-1.5 rounded-lg text-[0.85em] ' + (enabled ? 'bg-primary-500 text-white' : 'border border-surface-300 bg-surface-50 text-surface-600')}>
          {enabled ? 'فعال — فرموله‌سازی با مدل لوکال' : 'خاموش — ارسال مستقیم رونویسی'}
        </button>
        <span className="text-[0.85em]">
          {busy ? 'در حال probe…' : probe?.ok
            ? <span className="text-success">✅ مدل لوکال پاسخ داد: <b>{probe.model}</b> ({probe.baseUrl})</span>
            : <span className="text-warning break-all">⚠️ مدل لوکال در دسترس نیست: {probe?.error || 'نامشخص'} — relay تا روشن شدن مستقیم می‌رود</span>}
        </span>
      </div>
    </div>
  );
}
function TtsEngineSettings() {
  const [engine, setEngine] = useState<'edge' | 'local'>('edge');
  const [localState, setLocalState] = useState<{ available: boolean; reason?: string; hint?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const api = window.electronAPI as unknown as {
    getSettings?: () => Promise<Record<string, unknown>>;
    saveSettings?: (s: Record<string, unknown>) => Promise<unknown>;
    ttsStatus?: () => Promise<{ ok: boolean; voiceFa: string; voiceEn: string; engine?: string; local?: { available: boolean; reason?: string; hint?: string } }>;
  };

  const refresh = async () => {
    try {
      const s = await api.getSettings?.();
      setEngine(((s?.voice as { ttsEngine?: string } | undefined)?.ttsEngine) === 'local' ? 'local' : 'edge');
      const st = await api.ttsStatus?.();
      setLocalState(st?.local ?? { available: false, reason: 'local engine status unavailable (bridge older than v1.12)' });
    } catch { setLocalState({ available: false, reason: 'status check failed (browser preview?)' }); }
  };
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (next: 'edge' | 'local') => {
    if (next === 'local' && !localState?.available) {
      toast.error('موتور لوکال نصب نیست — اول اجرا کن: python scripts/install_local_tts.py');
      return;
    }
    setBusy(true);
    try {
      const raw = (await api.getSettings?.()) || {};
      await api.saveSettings?.({ ...raw, voice: { ...((raw.voice as Record<string, unknown>) || {}), ttsEngine: next } });
      setEngine(next);
      await refresh();
      toast.success(next === 'local' ? 'موتور لوکال (pocket-tts ONNX) — آفلین انتخاب شد' : 'موتور edge (ابری) انتخاب شد');
    } catch { toast.error('ذخیره تنظیم ناموفق بود'); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
      <div className="font-medium text-surface-900 mb-2">🎙️ موتور تبدیل متن به صدا</div>
      <p className="text-[0.85em] text-surface-600 mb-3">
        edge به مایکروسافت وصل می‌شود (کیفیت بالا، اینترنت لازم)؛ لوکال <b>pocket-tts-farsi ONNX</b>
        روی همین سیستم اجرا می‌شود (آفلین، CPU، لایسنس CC-BY-NC-4.0 — غیرتجاری).
        صدای سیستم همیشه فالبک صادقانه‌ی هر دو است.
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void pick('edge')} disabled={busy}
          className={'px-3 py-1.5 rounded-lg text-[0.85em] ' + (engine === 'edge' ? 'bg-primary-500 text-white' : 'border border-surface-300 bg-surface-50 text-surface-600')}>
          ☁️ edge (ابری)
        </button>
        <button onClick={() => void pick('local')} disabled={busy}
          className={'px-3 py-1.5 rounded-lg text-[0.85em] ' + (engine === 'local' ? 'bg-primary-500 text-white' : 'border border-surface-300 bg-surface-50 text-surface-600')}>
          💻 لوکال (pocket-tts)
        </button>
      </div>
      <div className="mt-2 text-[0.85em]">
        {localState === null && <span className="text-surface-500">در حال بررسی موتور لوکال…</span>}
        {localState?.available && <span className="text-success">✅ موتور لوکال نصب است — آماده به کار.</span>}
        {localState && !localState.available && (
          <span className="text-warning break-all">
            ❌ لوکال نصب نیست: {localState.reason || 'دلیل نامشخص'}{localState.hint && <> — {localState.hint}</>}
          </span>
        )}
      </div>
    </div>
  );
}

type VoiceStatusShape = {
  ok: boolean;
  configured: boolean;
  keyShape: boolean;
  stt: { model: string; available: boolean };
  tts: Array<{ model: string; available: boolean }>;
  models?: number;
  status?: number;
  error?: string;
};

// ---- Google voice (v1.13) — the optional second engine ------------------------
// The card never claims the key works. "تست دسترسی" asks the key's own free model
// list and prints the REAL answer (a 403/429 message verbatim), so the decision is
// made with information instead of a promise.
function GoogleVoiceSettings() {
  const [engine, setEngine] = useState<'local' | 'google'>('local');
  const [engines, setEngines] = useState<Array<{ id: string; label: string; note: string }>>([]);
  const [keyMask, setKeyMask] = useState('');
  const [status, setStatus] = useState<VoiceStatusShape | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const api = window.electronAPI as unknown as {
    voiceEngineGet?: () => Promise<{ engine: 'local' | 'google'; engines: Array<{ id: string; label: string; note: string }> }>;
    voiceEngineSet?: (id: 'local' | 'google') => Promise<{ ok: boolean; engine?: string; error?: string }>;
    googleVoiceStatus?: (apiKey: string) => Promise<VoiceStatusShape>;
    getSettings?: () => Promise<Record<string, unknown>>;
  };

  const findKey = async (): Promise<string> => {
    try {
      const raw = await api.getSettings?.();
      const providers = ((raw || {}) as { aiProviders?: Array<{ apiKey?: unknown }> }).aiProviders || [];
      const hit = providers
        .map((p) => (typeof p?.apiKey === 'string' ? p.apiKey.trim() : ''))
        .find((k) => /^AIza[0-9A-Za-z_-]{20,}$/.test(k));
      return hit || '';
    } catch {
      return '';
    }
  };

  useEffect(() => {
    void (async () => {
      const current = await loadVoiceEngine(); // also refreshes the renderer cache
      setEngine(current);
      try {
        const r = await api.voiceEngineGet?.();
        if (r?.engines) setEngines(r.engines);
      } catch { /* bridge absent in a browser preview */ }
      const key = await findKey();
      setKeyMask(key ? key.slice(0, 8) + '…' + key.slice(-4) : '');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickEngine = async (id: 'local' | 'google') => {
    setEngine(id);
    const r = await api.voiceEngineSet?.(id);
    if (r && r.ok === false) toast.error(r.error || 'تغییر موتور ناموفق بود');
    else {
      await setVoiceEngine(id); // the chat service uses the same value immediately
      toast.success(id === 'google' ? 'موتور صدا: Google Gemini' : 'موتور صدا: محلی');
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      const key = await findKey();
      setKeyMask(key ? key.slice(0, 8) + '…' + key.slice(-4) : '');
      const r = await api.googleVoiceStatus?.(key);
      setStatus(r || null);
      if (!r) toast.error('پل صوتی در دسترس نیست');
    } finally {
      setBusy(false);
    }
  };

  const fallbackEngines = [
    { id: 'local', label: 'محلی', note: '' },
    { id: 'google', label: 'Google', note: '' },
  ];

  return (
    <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
      <div className="font-medium text-surface-900 mb-2">🔀 موتور صدا — محلی یا Google Gemini</div>
      <p className="text-[0.85em] text-surface-600 mb-3">
        هم میکروفون و هم خواندن پاسخ‌ها از موتور انتخابی استفاده می‌کنند. محلی پیش‌فرض است
        (whisper + صدای ددالوس، بدون کلید و بدون شبکه). Google با همان کلید AI Studio کار می‌کند؛
        اگر کلید نباشد یا مجوز نداشته باشد، خطای واقعی نمایش داده می‌شود — هرگز رونویسی جعلی.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {(engines.length ? engines : fallbackEngines).map((e) => (
          <button key={e.id} onClick={() => void pickEngine(e.id as 'local' | 'google')} title={e.note}
            className={'px-2.5 py-1 rounded-lg border text-[0.85em] transition-colors ' + (engine === e.id ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-surface-300 bg-surface-50 text-surface-600 hover:border-primary-300')}>
            {e.label}
          </button>
        ))}
      </div>
      <div className="mt-3 text-[0.85em] space-y-1">
        <div>کلید دیده‌شده: <b className="os-num">{keyMask || '— کلید AIza… در Providers وارد نشده'}</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => void test()} disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-primary-500 text-white text-[0.85em] disabled:opacity-50">
            {busy ? 'در حال پرسیدن از Google…' : 'تست دسترسی (بدون مصرف سهمیه)'}
          </button>
          <span className="text-surface-500">فهرست مدل‌ها رایگان است؛ نتیجه همان است که Google می‌گوید.</span>
        </div>
        {status && (
          <div className="space-y-1 pt-1">
            {status.ok ? (
              <>
                <div>کلید: <b>معتبر</b> · {status.models ?? 0} مدل روی این کلید</div>
                <div>STT {status.stt.model}: {status.stt.available ? '✅ در دسترس' : '⛔ در فهرست این کلید نیست'}</div>
                {status.tts.map((t) => (
                  <div key={t.model}>TTS {t.model}: {t.available ? '✅ در دسترس' : '⛔ در فهرست این کلید نیست'}</div>
                ))}
              </>
            ) : (
              <div className="text-warning break-all">{status.error || 'تست ناموفق بود'}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function VoiceSettings() {
  const [stt, setStt] = useState<{ state: string; device: string | null; model: string; error?: string } | null>(null);
  const [tts, setTts] = useState<{ ok: boolean; voiceFa: string; voiceEn: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [sttModels, setSttModels] = useState<Array<{ id: string; label: string; note: string }>>([]);
  const { toast } = useToast();

  useEffect(() => {
    const api = window.electronAPI as unknown as {
      sttStatus?: () => Promise<{ state: string; device: string | null; model: string; error?: string }>;
      ttsStatus?: () => Promise<{ ok: boolean; voiceFa: string; voiceEn: string }>;
    };
    api.sttStatus?.().then(setStt).catch(() => setStt(null));
    api.ttsStatus?.().then(setTts).catch(() => setTts(null));
    const api2 = window.electronAPI as unknown as {
      sttModelGet?: () => Promise<{ model: string; models: Array<{ id: string; label: string; note: string }> }>;
    };
    api2.sttModelGet?.().then((r) => setSttModels(r.models || [])).catch(() => setSttModels([]));
  }, []);

  const pickSttModel = async (id: string) => {
    const apiS = window.electronAPI as unknown as {
      sttModelSet?: (id: string) => Promise<{ ok: boolean; model?: string; error?: string }>;
      sttStatus?: () => Promise<{ state: string; device: string | null; model: string; error?: string }>;
    };
    const r = await apiS.sttModelSet?.(id);
    if (r && r.ok) { toast.success('مدل رونویسی: ' + (r.model || id)); apiS.sttStatus?.().then(setStt).catch(() => undefined); }
    else toast.error(r && r.error ? r.error : 'تغییر مدل ناموفق بود');
  };

  const preview = async () => {
    setPreviewing(true);
    try {
      const api = window.electronAPI as unknown as { ttsSpeak?: (t: string, v?: string) => Promise<{ ok: boolean; error?: string }> };
      const r = await api.ttsSpeak?.('سلام. من ددالوس هستم، همکار معماری تو.');
      if (r && !r.ok) toast.error('TTS: ' + (r.error || 'failed'));
    } finally {
      setTimeout(() => setPreviewing(false), 4000);
    }
  };

  const stateLabel: Record<string, string> = {
    cold: 'آماده به بارگذاری',
    loading: 'در حال بارگذاری مدل',
    downloading: 'در حال دانلود مدل',
    ready: 'آماده',
    unavailable: 'در دسترس نیست',
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <h3 className="text-lg font-semibold text-surface-900">Voice</h3>
      {/* v1.13: the engine switch + the real Google eligibility test, before the
          local whisper card so the choice that governs both paths comes first. */}
      <GoogleVoiceSettings />
      <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
        <div className="font-medium text-surface-900 mb-2">🎙️ گفتار به متن — Whisper محلی</div>
        <p className="text-[0.85em] text-surface-600 mb-3">
          ضبط با میکروفون روی دستگاه خودت رونویسی می‌شود — بدون ارسال صوت به هیچ سروری.
          مدل پیش‌فرض large-v3-turbo روی GPU اجرا می‌شود؛ مدل کامل large-v3 دقیق‌تر ولی کندتر است.
        </p>
        <div className="text-[0.85em] space-y-1">
          <div>وضعیت: <b>{stt ? (stateLabel[stt.state] || stt.state) : 'پل در دسترس نیست'}</b></div>
          <div>دستگاه: <b>{stt?.device ? (stt.device === 'cuda' ? 'GPU (CUDA fp16)' : 'CPU (int8)') : '—'}</b></div>
          <div className="text-surface-500 break-all">مدل: {stt?.model || '—'}</div>
          {sttModels.length > 0 && (
            <div className="mt-2">
              <div className="text-surface-500 mb-1">انتخاب مدل رونویسی:</div>
              <div className="flex flex-wrap gap-1.5">
                {sttModels.map((m) => (
                  <button key={m.id} onClick={() => void pickSttModel(m.id)}
                    title={m.note}
                    className={'px-2.5 py-1 rounded-lg border text-[0.85em] transition-colors ' + (stt?.model === m.id ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-surface-300 bg-surface-50 text-surface-600 hover:border-primary-300')}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {stt?.error && <div className="text-warning break-all">{stt.error}</div>}
        </div>
      </div>
      {/* ---- v1.12: TTS engine (edge = cloud, local = pocket-tts ONNX, honest availability) ---- */}
      <TtsEngineSettings />
      {/* ---- v1.12: the voice↔API relay — the local model formulates the turn ---- */}
      <VoiceRelaySettings />
      <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
        <div className="font-medium text-surface-900 mb-2">🔊 صدای ددالوس — edge-tts استریمی</div>
        <p className="text-[0.85em] text-surface-600 mb-3">
          صدای فارسی طبیعی (fa-IR-Farid) که پاسخ‌ها را با شروع زودهنگام می‌خواند؛
          فالبک صادقانه به صدای سیستم در صورت قطعی شبکه.
        </p>
        <div className="text-[0.85em] space-y-1">
          <div>صدای فارسی: <b>{tts?.voiceFa || 'fa-IR-FaridNeural'}</b></div>
          <div>صدای انگلیسی: <b>{tts?.voiceEn || 'en-US-GuyNeural'}</b></div>
        </div>
        <button
          onClick={() => void preview()}
          disabled={previewing}
          className="mt-3 px-3 py-1.5 rounded-lg bg-primary-500 text-white text-[0.85em] disabled:opacity-50">
          {previewing ? 'در حال پخش…' : 'پیش‌نمایش صدا'}
        </button>
      </div>
    </div>
  );
}

// ---- Offline co-pilot (v1.11) — LM Studio on 127.0.0.1:1234 ------------------
// The status shown here is what the local server ACTUALLY answered (the probe
// runs in the main process). When the cloud provider is unreachable — refused /
// no route / reset / connect timeout ONLY — the chat retries that turn on this
// brain and says so in the process panel; an auth or model error is never
// rerouted, so this can't hide a broken key behind a local answer.
function OfflineCopilotSettings() {
  const [probe, setProbe] = useState<LocalProbeShape | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');

  const api = window.electronAPI as unknown as {
    getSettings?: () => Promise<Record<string, unknown>>;
    saveSettings?: (s: Record<string, unknown>) => Promise<unknown>;
  };

  const runProbe = async (override?: string) => {
    setBusy(true);
    try {
      setProbe(await probeOfflineCopilot({ force: true, ...(override ? { baseUrl: override } : {}) }));
    } finally {
      setBusy(false);
    }
  };

  const persist = async (patch: LocalCopilotSettings) => {
    try {
      const raw = (await api.getSettings?.()) || {};
      const cfg = { ...((raw.localCopilot || {}) as LocalCopilotSettings), ...patch };
      await api.saveSettings?.({ ...raw, localCopilot: cfg });
    } catch { /* browser preview: session-only */ }
    resetOfflineCopilotCache();
  };

  useEffect(() => {
    void (async () => {
      try {
        const raw = (await api.getSettings?.()) || {};
        const cfg = (raw.localCopilot || {}) as LocalCopilotSettings;
        setEnabled(cfg.enabled !== false);
        setModel(cfg.model || '');
        setBaseUrl(cfg.baseUrl || '');
      } catch { /* keep the defaults */ }
    })();
    void runProbe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeModel = probe?.ok ? (model && probe.models.includes(model) ? model : probe.model) : null;

  return (
    <div className="space-y-4 max-w-2xl">
      <h3 className="text-lg font-semibold text-surface-900">Offline Co-pilot</h3>
      <div className="rounded-xl border border-surface-300 bg-surface-100 p-4">
        <div className="font-medium text-surface-900 mb-2">💻 دستیار آفلاین — سرور محلی (LM Studio)</div>
        <p className="text-[0.85em] text-surface-600 mb-3">
          وقتی اتصال به مدل ابری ممکن نباشد، همان لحظه همین مدل محلی (فاین‌تیون Revit) کار را ادامه می‌دهد
          و در پنل فرآیند اعلام می‌شود. فقط خطای «اتصال» باعث سوئیچ می‌شود؛ خطای کلید، نام مدل یا محدودیت نرخ
          دست‌نخورده و صادقانه گزارش می‌شود.
        </p>
        <div className="text-[0.85em] space-y-1">
          <div>آدرس: <span className="text-surface-500 break-all">{probe?.baseUrl || LOCAL_COPILOT_BASE}</span></div>
          <div>وضعیت: <b>{busy ? 'در حال بررسی…' : probe?.ok ? 'آماده' : 'در دسترس نیست'}</b></div>
          {activeModel && <div>مدل انتخابی: <b>{activeModel}</b></div>}
          {probe?.error && <div className="text-warning break-all">{probe.error}</div>}
          {probe?.hint && <div className="text-surface-500">{probe.hint}</div>}
          {probe?.attempts && probe.attempts.length > 1 && !probe.ok && (
            <div className="text-surface-500 mt-1">
              {probe.attempts.map((a) => (
                <div key={a.baseUrl} className="break-all">• {a.baseUrl}: {a.error}</div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-2">
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={probe?.baseUrl || LOCAL_COPILOT_BASE}
              className="flex-1 min-w-[14rem] px-2.5 py-1.5 rounded-lg border border-surface-300 bg-surface-50 text-[0.85em] text-surface-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={() => { const v = baseUrl.trim(); void persist({ baseUrl: v }); void runProbe(v || undefined); }}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg border border-surface-300 bg-surface-50 text-surface-700 text-[0.85em] disabled:opacity-50">
              ذخیره آدرس و بررسی
            </button>
          </div>
          {probe?.ok && probe.models.length > 0 && (
            <div className="mt-2">
              <div className="text-surface-500 mb-1">مدل‌هایی که سرور خودش اعلام کرد:</div>
              <div className="flex flex-wrap gap-1.5">
                {probe.models.map((m) => (
                  <button key={m} onClick={() => { setModel(m); void persist({ model: m }); }}
                    className={'px-2.5 py-1 rounded-lg border text-[0.85em] transition-colors ' + (m === activeModel ? 'border-primary-400 bg-primary-50 text-primary-700' : 'border-surface-300 bg-surface-50 text-surface-600 hover:border-primary-300')}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={() => void runProbe()} disabled={busy}
            className="px-3 py-1.5 rounded-lg border border-surface-300 bg-surface-50 text-surface-700 text-[0.85em] disabled:opacity-50">
            {busy ? 'در حال بررسی…' : 'بررسی مجدد'}
          </button>
          <button onClick={() => { const next = !enabled; setEnabled(next); void persist({ enabled: next }); }}
            className={'px-3 py-1.5 rounded-lg text-[0.85em] ' + (enabled ? 'bg-primary-500 text-white' : 'border border-surface-300 bg-surface-50 text-surface-600')}>
            {enabled ? 'فعال — سوئیچ خودکار در قطعی اتصال' : 'خاموش — سوئیچ نمی‌کند'}
          </button>
        </div>
      </div>
    </div>
  );
}

function AIModelsSettings({ settings, onSave, onManageProviders }: {
  settings: any;
  onSave: (updates: any) => void;
  onManageProviders: () => void;
}) {
  const providers: ProviderLike[] = settings.aiProviders || [];
  const enabledProviders = providers.filter((p) => p.enabled);
  const defaultInfo = findDefaultModelInfo(settings);
  const opencodePreset = PROVIDER_PRESETS.find((p) => p.key === 'opencode');
  const opencodeExists = providers.some((p) => p.name === 'OpenCode Zen');

  const defaultStatus = defaultInfo
    ? defaultInfo.provider.enabled && defaultInfo.model.enabled
      ? 'Default: ' + defaultInfo.provider.name + ' — ' + (defaultInfo.model.displayName || defaultInfo.model.name)
      : 'The current default is disabled — the first enabled provider is used until you pick another.'
    : settings.defaultModel
      ? 'The saved default no longer exists — the first enabled provider is used until you pick another.'
      : 'Automatic: the first enabled provider and model is used.';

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
            Select the default model for AI operations. Only enabled providers and models are listed.
          </p>
          <select
            className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-[border-color,box-shadow] duration-150"
            value={settings.defaultModel || ''}
            onChange={(e) => onSave({ defaultModel: e.target.value })}
          >
            <option value="">Automatic — first enabled provider/model</option>
            {enabledProviders.map((provider) => {
              const models = (provider.models || []).filter((m) => m.enabled);
              if (models.length === 0) return null;
              return (
                <optgroup key={provider.id} label={provider.name}>
                  {models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {(model.displayName || model.name) +
                        (model.displayName && model.displayName !== model.name ? ' (' + model.name + ')' : '')}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          <p className="text-xs text-surface-500 mt-2">{defaultStatus}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          actions={
            providers.length > 0 && (
              <Button variant="secondary" size="sm" onClick={onManageProviders}>
                Open AI Providers
              </Button>
            )
          }
        >
          <CardTitle>Providers</CardTitle>
        </CardHeader>
        <CardContent>
          {providers.length === 0 ? (
            <div className="text-center py-6 space-y-3">
              <p className="text-sm text-surface-500">No AI providers configured yet.</p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {opencodePreset && (
                  <Button
                    size="sm"
                    disabled={opencodeExists}
                    onClick={() => onSave({ aiProviders: [...providers, presetToProvider(opencodePreset)] })}
                  >
                    Connect OpenCode Zen (free models)
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={onManageProviders}>
                  Open AI Providers
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {providers.map((provider) => {
                const total = (provider.models || []).length;
                const enabledCount = (provider.models || []).filter((m) => m.enabled).length;
                const isDefaultHolder = defaultInfo?.provider.id === provider.id;
                return (
                  <div key={provider.id} className="flex items-center justify-between gap-3 p-3 bg-surface-50 rounded-lg">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={'w-2 h-2 rounded-full shrink-0 ' + (provider.enabled ? 'bg-success' : 'bg-surface-300')} />
                      <div className="min-w-0">
                        <p className="font-medium text-surface-900 truncate">
                          {provider.name}
                          {isDefaultHolder && (
                            <span className="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-200">
                              default
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-surface-500">
                          {provider.type} · {enabledCount}/{total} models enabled
                          {!provider.enabled && ' · disabled'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="ghost" size="sm" onClick={onManageProviders}>
                        Manage →
                      </Button>
                      <DeleteButton
                        onConfirm={() => onSave(deleteProviderFrom(settings, provider.id))}
                        label="Delete"
                        confirmLabel="Confirm delete"
                      />
                      <ToggleSwitch
                        checked={!!provider.enabled}
                        onChange={(v) => onSave(setProviderEnabled(settings, provider.id, v))}
                        label={provider.enabled ? 'Disable provider' : 'Enable provider'}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// AI Providers Settings — full management cards: detect/fetch/test, enable
// toggle, delete, and per-model enable/remove.
function AIProvidersSettings({ settings, onSave }: { settings: any; onSave: (updates: any) => void }) {
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; error?: string; testing?: boolean }>>({});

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

  // Manual add: stable unique id (providerId-modelName, same scheme Fetch uses)
  // and no duplicate names within a provider.
  const handleAddModel = (providerId: string, modelName: string) => {
    if (!modelName.trim()) return;
    const providers = (settings.aiProviders || []).map((p: any) => {
      if (p.id !== providerId) return p;
      const models = p.models || [];
      if (models.some((m: any) => m.name === modelName.trim())) return p;
      return {
        ...p,
        models: [...models, { id: providerId + '-' + modelName.trim(), name: modelName.trim(), enabled: true }],
      };
    });
    onSave({ aiProviders: providers });
  };

  const handleRemoveModel = (providerId: string, modelId: string) => {
    onSave(removeModelFrom(settings, providerId, modelId));
  };

  const handleToggleModel = (providerId: string, modelId: string, enabled: boolean) => {
    onSave(setModelEnabled(settings, providerId, modelId, enabled));
  };

  const handleDeleteProvider = (providerId: string) => {
    onSave(deleteProviderFrom(settings, providerId));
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
      const provider = findProvider(settings, providerId);
      const providers = (settings.aiProviders || []).map((p: any) =>
        p.id === providerId
          ? {
              ...p,
              models: result.models.map((m) => ({
                id: p.id + '-' + m.id,
                name: m.id,
                displayName: m.displayName,
                enabled: true,
              })),
            }
          : p
      );
      const updates: Record<string, unknown> = { aiProviders: providers };
      // Fetching replaces the whole catalog; drop a default that no longer resolves.
      if (
        settings.defaultModel &&
        provider &&
        (provider.models || []).some((m: any) => m.id === settings.defaultModel) &&
        !result.models.some((m) => providerId + '-' + m.id === settings.defaultModel)
      ) {
        updates.defaultModel = '';
      }
      onSave(updates);
      setFetchResults((prev) => ({ ...prev, [providerId]: result.models.length + ' models fetched in ' + result.latency + 'ms' }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Fetch failed';
      setFetchResults((prev) => ({ ...prev, [providerId]: 'Error: ' + message }));
    } finally {
      setFetchingModels((prev) => ({ ...prev, [providerId]: false }));
    }
  };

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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-surface-900 mb-2">AI Providers</h3>
          <p className="text-sm text-surface-500">Configure AI model providers</p>
        </div>
        <Button onClick={() => setIsAddingProvider((v) => !v)}>
          {isAddingProvider ? 'Close' : 'Add Provider'}
        </Button>
      </div>

      {isAddingProvider && (
        <AddProviderCard settings={settings} onSave={onSave} onClose={() => setIsAddingProvider(false)} />
      )}

      {settings.aiProviders?.length === 0 && !isAddingProvider && (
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
                  <ToggleSwitch
                    checked={!!provider.enabled}
                    onChange={(v) => onSave(setProviderEnabled(settings, provider.id, v))}
                    label={provider.enabled ? 'Disable provider' : 'Enable provider'}
                  />
                  <DeleteButton onConfirm={() => handleDeleteProvider(provider.id)} />
                </div>
              }
            >
              <CardTitle>
                {provider.name}
                {provider.enabled === false && (
                  <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/25">
                    Disabled
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className={'space-y-2' + (provider.enabled === false ? ' opacity-60' : '')}>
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
                  onToggle={(modelId, enabled) => handleToggleModel(provider.id, modelId, enabled)}
                />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

// Shared "Add Provider" card: preset grid + manual form, so both the AI Models
// and AI Providers pages create providers through one implementation.
function AddProviderCard({ settings, onSave, onClose }: { settings: any; onSave: (updates: any) => void; onClose?: () => void }) {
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

  const handleAddProvider = () => {
    if (!newProvider.name.trim()) return;

    const provider = {
      id: Date.now().toString(36),
      ...newProvider,
      models: [],
      enabled: true,
    };

    onSave({ aiProviders: [...(settings.aiProviders || []), provider] });
    setNewProvider({ name: '', type: 'openai', apiKey: '', baseUrl: '' });
    onClose?.();
  };

  const addPreset = (preset: ProviderPreset) => {
    const exists = (settings.aiProviders || []).some((p: any) => p.name === preset.label);
    if (exists) return;
    onSave({ aiProviders: [...(settings.aiProviders || []), presetToProvider(preset)] });
    onClose?.();
  };

  return (
    <Card>
      <CardHeader
        actions={
          onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          )
        }
      >
        <CardTitle>Add Provider</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-surface-700 mb-2">From presets</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PROVIDER_PRESETS.map((preset) => {
                const exists = (settings.aiProviders || []).some((p: any) => p.name === preset.label);
                return (
                  <button
                    key={preset.key}
                    onClick={() => addPreset(preset)}
                    disabled={exists}
                    className={
                      'text-left px-3 py-2 rounded-lg border text-sm transition-colors ' +
                      (exists
                        ? 'border-surface-200 bg-surface-100 text-surface-400 cursor-not-allowed'
                        : 'border-surface-200 bg-surface-50 hover:border-primary-400 hover:bg-primary-50')
                    }
                  >
                    <span className="font-medium text-surface-900">{preset.label}{exists ? ' ✓' : ''}</span>
                    <span className="block text-xs text-surface-400 mt-0.5">{preset.note || preset.baseUrl}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-surface-200">
            <p className="text-sm font-medium text-surface-700 mb-2">Or add manually</p>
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
                  className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-[border-color,box-shadow] duration-150"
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
                <Button onClick={handleAddProvider} disabled={!newProvider.name.trim()}>
                  Add Provider
                </Button>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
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

// MCP Settings — REAL dynamic registry (v1.3): shows the built-in + custom
// servers, live status and tool counts, add/remove/enable. No fake list.
interface McpServerRow {
  id: string; name: string; builtin: boolean; enabled: boolean;
  command: string; args: string[]; cwd: string | null;
  running: boolean; toolCount: number | null;
}

function MCPSettings(_: { settings: any; onSave: (updates: any) => void }) {
  const [servers, setServers] = useState<McpServerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ id: '', command: 'node', args: '', cwd: '' });
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setServers(await window.electronAPI.mcpListServers());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load MCP registry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const addServer = async () => {
    if (!form.id.trim() || !form.command.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await window.electronAPI.mcpAddServer({
        id: form.id.trim(),
        command: form.command.trim(),
        args: form.args.trim() ? form.args.trim().split(/\s+/) : [],
        cwd: form.cwd.trim() || undefined,
      });
      setForm({ id: '', command: 'node', args: '', cwd: '' });
      setShowAdd(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add server');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row: McpServerRow) => {
    try {
      await window.electronAPI.mcpToggleServer(row.id, !row.enabled);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not toggle server');
    }
  };

  const remove = async (row: McpServerRow) => {
    try {
      await window.electronAPI.mcpRemoveServer(row.id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove server');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-surface-900 mb-1">MCP Servers</h3>
          <p className="text-sm text-surface-500">
            Every enabled server&apos;s tools are callable by the chat agent (via <code className="text-primary-600">mcp_tool</code>) — add your own servers here.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>↻ Refresh</Button>
          <Button variant="primary" size="sm" onClick={() => setShowAdd((v) => !v)}>+ Add server</Button>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg border border-error/30 bg-error/5 text-sm text-error">{error}</div>}

      {showAdd && (
        <Card>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-surface-600 mb-1">Server id (unique)</label>
                <Input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="my-mcp" />
              </div>
              <div>
                <label className="block text-xs font-medium text-surface-600 mb-1">Command</label>
                <Input value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} placeholder="node / npx / python" />
              </div>
              <div>
                <label className="block text-xs font-medium text-surface-600 mb-1">Arguments (space-separated)</label>
                <Input value={form.args} onChange={(e) => setForm({ ...form, args: e.target.value })} placeholder="C:\\path\\server.js" />
              </div>
              <div>
                <label className="block text-xs font-medium text-surface-600 mb-1">Working directory (optional)</label>
                <Input value={form.cwd} onChange={(e) => setForm({ ...form, cwd: e.target.value })} placeholder="C:\\path\\to\\server" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-3">
              <Button variant="ghost" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button variant="primary" size="sm" disabled={busy || !form.id.trim() || !form.command.trim()} onClick={() => void addServer()}>
                {busy ? 'Adding…' : 'Add server'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <div className="space-y-3">
            {loading && <p className="text-sm text-surface-500">Loading registry…</p>}
            {!loading && !servers.length && <p className="text-sm text-surface-500">No servers registered.</p>}
            {servers.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 p-3 bg-surface-50 rounded-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 bg-surface-200 rounded-lg flex items-center justify-center shrink-0">
                    <span className="text-xs font-mono">📡</span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-surface-900 font-mono text-sm truncate">
                      {s.id}
                      {s.builtin && <span className="ml-2 text-[10px] uppercase tracking-wide text-surface-400">built-in</span>}
                    </p>
                    <p className="text-xs text-surface-500 truncate">
                      {s.command} {s.args.join(' ')}
                      {s.toolCount != null ? ` · ${s.toolCount} tools` : s.enabled ? ' · not probed' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={'status-dot ' + (s.running ? 'dot-ok' : 'dot-idle')} title={s.running ? 'server process running' : 'spawns on first use'} />
                  <button
                    onClick={() => void toggle(s)}
                    className={'px-2 py-1 rounded-md text-xs font-semibold border transition-colors ' + (s.enabled ? 'bg-primary-500 text-white border-primary-500' : 'bg-surface-100 text-surface-500 border-surface-300')}
                  >
                    {s.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button onClick={() => void remove(s)} title={s.builtin ? 'Disable (built-ins stay registered)' : 'Remove'} className="text-surface-400 hover:text-error px-1">🗑</button>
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

// Developer Settings — real tools, nothing pretended.
//
// The old panel printed a User-Agent string and then told you DevTools exist
// "only in a dev build", which was both false and useless. This one talks to the
// main process: it opens the actual detached DevTools window, and it reads the
// console ring buffer that the same DevTools window shows, so the in-app Logs
// view and the developer console can never disagree.
function DeveloperSettings({ onNotify }: { onNotify: (message: string) => void }) {
  const [devtoolsOpen, setDevtoolsOpen] = React.useState<boolean | null>(null);
  const [supported, setSupported] = React.useState(true);
  const [logs, setLogs] = React.useState<Array<{ at: string; level: string; text: string; source?: string }>>([]);
  const [system, setSystem] = React.useState<{ platform?: string; arch?: string; electronVersion?: string; nodeVersion?: string; appVersion?: string; isDev?: boolean } | null>(null);
  const [autoscroll, setAutoscroll] = React.useState(true);
  const [boot, setBoot] = React.useState<{ exists: boolean; path: string; text: string } | null>(null);

  const pull = React.useCallback(async () => {
    const api = window.electronAPI;
    if (!api?.logsList) return;
    const [status, lines, startup] = await Promise.all([
      api.devtoolsStatus(),
      api.logsList(),
      api.logsStartup ? api.logsStartup() : Promise.resolve({ exists: false, path: '', text: '' }),
    ]);
    setDevtoolsOpen(status.open);
    setSupported(status.supported);
    setLogs(lines || []);
    setBoot(startup);
  }, []);

  React.useEffect(() => {
    void pull();
    void window.electronAPI?.getSystemInfo().then((i) => setSystem(i)).catch(() => undefined);
    const iv = window.setInterval(() => void pull(), 2000);
    return () => window.clearInterval(iv);
  }, [pull]);

  const toggleDevtools = async () => {
    const api = window.electronAPI;
    if (!api?.devtoolsToggle) return onNotify('DevTools bridge unavailable in this build.');
    const res = await api.devtoolsToggle();
    setDevtoolsOpen(res.open);
    setSupported(res.supported);
    onNotify(res.open ? 'DevTools opened (detached window).' : 'DevTools closed.');
  };

  const levelColor = (l: string) =>
    l === 'error' ? 'text-error' : l === 'warning' ? 'text-warning' : l === 'debug' ? 'text-surface-400' : 'text-surface-700';

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-surface-900 mb-2">Developer</h3>
        <p className="text-sm text-surface-500">Real DevTools, the live console ring buffer, and this machine's runtime.</p>
      </div>

      <Card>
        <CardContent>
          <div className="os-num grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-xs text-surface-600">
            <span>electron {system?.electronVersion || '—'}</span>
            <span>node {system?.nodeVersion || '—'}</span>
            <span>app v{system?.appVersion || '—'}</span>
            <span>{system?.platform || '—'} · {system?.arch || '—'}</span>
            <span>{system?.isDev ? 'dev build' : 'packaged build'}</span>
            <span>devtools {devtoolsOpen == null ? '—' : devtoolsOpen ? 'open' : 'closed'}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <div className="flex items-center gap-3 mb-3">
            <Button variant="secondary" onClick={() => void toggleDevtools()} disabled={!supported}>
              {devtoolsOpen ? 'Close DevTools' : 'Open DevTools'}
            </Button>
            <Button variant="ghost" onClick={() => void window.electronAPI.logsClear().then(() => pull())}>Clear logs</Button>
            <label className="ml-auto flex items-center gap-2 text-xs text-surface-500">
              <input type="checkbox" checked={autoscroll} onChange={(e) => setAutoscroll(e.target.checked)} /> autoscroll
            </label>
          </div>

          {boot?.exists && (
            <div className="mb-3 rounded-lg border border-error/40 bg-error/5 p-2.5">
              <p className="text-xs font-medium text-error mb-1">
                A previous startup wrote errors — a subsystem failed while booting.
              </p>
              <pre className="os-scroll os-num text-[11px] text-surface-700 max-h-[140px] overflow-auto whitespace-pre-wrap">{boot.text}</pre>
              <p className="text-[10px] text-surface-400 mt-1">{boot.path}</p>
            </div>
          )}

          <div
            className="os-scroll rounded-lg border border-surface-200 bg-surface-50 p-2 max-h-[320px] overflow-y-auto os-num text-[11px] leading-relaxed"
            ref={(el) => { if (el && autoscroll && devtoolsOpen !== null) el.scrollTop = 0; }}
          >
            {logs.length === 0 ? (
              <p className="text-surface-400 p-2">No console output captured yet. Warnings and errors from the renderer land here (newest first).</p>
            ) : (
              logs.map((l, i) => (
                <div key={i} className="flex gap-2 px-1.5 py-0.5">
                  <span className="text-surface-400 shrink-0">{new Date(l.at).toLocaleTimeString()}</span>
                  <span className={'shrink-0 uppercase ' + levelColor(l.level)}>{l.level}</span>
                  <span className="text-surface-700 break-all">{l.text}</span>
                </div>
              ))
            )}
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

function ModelManager({ provider, onAdd, onRemove, onToggle }: {
  provider: { models?: ModelLike[] };
  onAdd: (name: string) => void;
  onRemove: (modelId: string) => void;
  onToggle: (modelId: string, enabled: boolean) => void;
}) {
  const [newModel, setNewModel] = useState('');

  return (
    <div className="pt-2 border-t border-surface-200">
      <p className="text-sm font-medium text-surface-700 mb-2">Models</p>
      {(provider.models || []).length === 0 && (
        <p className="text-xs text-surface-400 mb-2">No models added yet.</p>
      )}
      <div className="space-y-1 mb-2">
        {(provider.models || []).map((model) => (
          <div key={model.id} className="flex items-center justify-between gap-2 px-2 py-1.5 bg-surface-50 rounded text-sm">
            <label className="flex items-center gap-2 min-w-0 cursor-pointer" title={model.enabled ? 'Enabled — click to disable' : 'Disabled — click to enable'}>
              <input
                type="checkbox"
                className="accent-primary-500 shrink-0"
                checked={!!model.enabled}
                onChange={(e) => onToggle(model.id, e.target.checked)}
              />
              <span className="min-w-0 truncate">
                <span className={model.enabled ? 'text-surface-800' : 'text-surface-400 line-through'}>
                  {model.displayName || model.name}
                </span>
                {model.displayName && model.displayName !== model.name && (
                  <span className="ml-2 text-xs font-mono text-surface-400">{model.name}</span>
                )}
              </span>
            </label>
            <button
              className="text-xs text-error hover:underline shrink-0"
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
