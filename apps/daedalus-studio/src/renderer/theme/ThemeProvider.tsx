// ThemeProvider — the single owner of the applied theme.
// Reads appearance.theme (light | dark | system) from the settings store and
// reflects it on <html> as the `dark` class (Tailwind darkMode: 'class').
// 'system' follows the OS live via matchMedia. The persisted choice lives in
// settings.json (already saved by Settings → Appearance); this component only
// derives the *applied* class from it — one state, one owner.
import React, { createContext, useContext } from 'react';
import { useSettingsStore } from '../stores/settingsStore';
import { applyThemePack, applySkin, DEFAULT_THEME_ID, DEFAULT_SKIN_ID } from '../services/themes';
import { applyUiScale } from '../services/uiScale';

type ThemeChoice = 'light' | 'dark' | 'system';

interface ThemeCtx { choice: ThemeChoice; applied: 'light' | 'dark' }
const ThemeContext = createContext<ThemeCtx>({ choice: 'light', applied: 'light' });

export function useTheme(): ThemeCtx {
  return useContext(ThemeContext);
}

function applyTheme(choice: ThemeChoice): 'light' | 'dark' {
  const root = document.documentElement;
  if (choice === 'dark') {
    root.classList.add('dark');
    root.classList.remove('light');
    return 'dark';
  }
  if (choice === 'light') {
    root.classList.add('light');
    root.classList.remove('dark');
    return 'light';
  }
  // system: no explicit class — the OS media query in globals.css decides
  root.classList.remove('light');
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.classList.toggle('dark', dark);
  return dark ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Hydrate settings ONCE, app-wide. The title bar can change theme, density and
  // font from any route, so leaving hydration to the Chat/Settings routes meant an
  // un-hydrated store was what those controls read and wrote: appearance looked
  // dead, and the first click persisted defaults over the real settings file.
  const loadSettings = useSettingsStore((s) => s.loadSettings);
  React.useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const raw = useSettingsStore((s) => s.settings.appearance?.theme);
  const choice: ThemeChoice = raw === 'dark' || raw === 'light' || raw === 'system' ? raw : 'light';

  const [applied, setApplied] = React.useState<'light' | 'dark'>(() => applyTheme(choice));

  React.useEffect(() => {
    setApplied(applyTheme(choice));
    if (choice !== 'system') return;
    // follow OS changes live while in system mode
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setApplied(applyTheme('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [choice]);

  // Theme pack (accent + glow + texture) — owned by the same persisted settings;
  // default when unset. The pack only recolors CSS vars; light/dark ink stays
  // controlled by the class logic above.
  const themeId = useSettingsStore((s) => (s.settings.appearance as unknown as { themeId?: string } | undefined)?.themeId) as string | undefined;
  React.useEffect(() => {
    const pack = applyThemePack(themeId || DEFAULT_THEME_ID);
    const root = document.documentElement;
    root.style.setProperty('--theme-texture', pack.texture.surface);
    root.style.setProperty('--theme-texture-dark', pack.texture.surfaceDark);
    root.style.setProperty('--theme-hero', pack.texture.hero);
    root.dataset.themeTexture = pack.texture.surface;
    root.dataset.themeTextureDark = pack.texture.surfaceDark;
    root.dataset.themeHero = pack.texture.hero;
  }, [themeId]);

  // Material skin (surface treatment) and interface density. Both are plain
  // settings, so switching either one is instant and survives a restart.
  const skin = useSettingsStore((s) => s.settings.appearance?.skin) as string | undefined;
  const density = useSettingsStore((s) => s.settings.appearance?.density) as string | undefined;
  React.useEffect(() => {
    applySkin(skin || DEFAULT_SKIN_ID);
  }, [skin]);
  React.useEffect(() => {
    document.documentElement.setAttribute('data-density', density || 'comfort');
  }, [density]);

  // Interface font size. The Appearance slider used to write `appearance.fontSize`
  // that NOTHING consumed — the number moved and the interface never did. It now
  // goes through services/uiScale, which applies a real page-zoom factor in the
  // main process (text and layout scale together, 100vh still fits the window).
  const fontSize = useSettingsStore((s) => s.settings.appearance?.fontSize);
  React.useEffect(() => {
    void applyUiScale(fontSize);
  }, [fontSize]);

  return <ThemeContext.Provider value={{ choice, applied }}>{children}</ThemeContext.Provider>;
}
