import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../theme/ThemeProvider';
import { useSettingsStore } from '../../stores/settingsStore';
import { SKINS, applySkin, getSkin, type SkinId } from '../../services/themes';
import { openPalette } from '../../services/commands';
import { clampUiFont, UI_FONT_MAX, UI_FONT_MIN } from '../../services/uiScale';
import type { WindowStateShape } from '../../types/electron';

// TitleBar — the app runs frameless, so this *is* the window chrome. Three
// controls are drawn here in DAEDALUS's own language (hairline glyphs, the only
// accent being the close button on hover); nothing is borrowed from another
// platform, and the OS frame is one line away (`frame: true` in main/index.ts).
//
// What it also carries, because a title bar is the one strip that is always
// visible: the density switch (comfort / compact / narrow — as a real setting
// that CSS consumes), the theme switch, the command palette and developer mode.
// Every control reads the persisted settings, so the bar never lies about state.

const DENSITIES: Array<{ id: 'comfort' | 'compact' | 'narrow'; label: string }> = [
  { id: 'comfort', label: 'Comfort' },
  { id: 'compact', label: 'Compact' },
  { id: 'narrow', label: 'Narrow' },
];

export function TitleBar() {
  const { choice, applied } = useTheme();
  const density = useSettingsStore((s) => s.settings.appearance?.density) || 'comfort';
  const skin = useSettingsStore((s) => s.settings.appearance?.skin) as SkinId | undefined;
  const fontPx = clampUiFont(useSettingsStore((s) => s.settings.appearance?.fontSize));
  const updateAppearance = useSettingsStore((s) => s.updateAppearance);

  const [winState, setWinState] = useState<WindowStateShape | null>(null);
  const [devtoolsOpen, setDevtoolsOpen] = useState(false);
  const [skinOpen, setSkinOpen] = useState(false);
  const skinRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.windowState) return;
    api.windowState().then(setWinState).catch(() => setWinState(null));
    const off = api.onWindowState?.(setWinState);
    return () => off?.();
  }, []);

  useEffect(() => {
    window.electronAPI?.devtoolsStatus?.().then((s) => setDevtoolsOpen(!!s?.open)).catch(() => undefined);
  }, []);

  // The material menu closes the way a menu should: click outside, or Escape.
  // It used to close on mouseleave, which made it feel broken the moment the
  // cursor crossed the gap between the button and the list.
  useEffect(() => {
    if (!skinOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!skinRef.current || !skinRef.current.contains(e.target as Node)) setSkinOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSkinOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [skinOpen]);

  const control = (action: 'minimize' | 'toggle-maximize' | 'close') =>
    window.electronAPI?.windowControl?.(action).catch(() => undefined);

  const toggleDevtools = async () => {
    try {
      const res = await window.electronAPI?.devtoolsToggle?.();
      setDevtoolsOpen(!!res?.open);
    } catch {
      // DevTools can be unavailable if the window is gone — the button simply
      // does nothing rather than pretending it opened.
    }
  };

  const pickSkin = (id: SkinId) => {
    applySkin(id);
    setSkinOpen(false);
    void updateAppearance({ skin: id });
  };

  const maximized = !!winState?.maximized;

  return (
    <header className="tb" role="banner">
      <span className="tb-mark">
        <i aria-hidden="true" />
        DAEDALUS STUDIO
      </span>

      {/* Density — writes the same field ThemeProvider reflects onto <html>. */}
      <div className="tb-seg" role="group" aria-label="Interface density">
        {DENSITIES.map((d) => (
          <button
            key={d.id}
            type="button"
            data-on={density === d.id}
            onClick={() => void updateAppearance({ density: d.id })}
            title={`Interface density: ${d.label}`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Theme — light / dark / follow the system. */}
      <div className="tb-seg" role="group" aria-label="Theme">
        {(['light', 'dark', 'system'] as const).map((t) => (
          <button
            key={t}
            type="button"
            data-on={choice === t}
            onClick={() => void updateAppearance({ theme: t })}
            title={t === 'system' ? 'Follow the operating system' : `${t} theme`}
          >
            {t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : 'Auto'}
          </button>
        ))}
      </div>

      {/* Interface scale — the Appearance font size, where it is always visible.
          It writes the same persisted field the Appearance slider owns, so the two
          controls can never disagree. */}
      <div className="tb-font" role="group" aria-label="Interface text size">
        <button
          type="button"
          onClick={() => void updateAppearance({ fontSize: clampUiFont(fontPx - 1) })}
          disabled={fontPx <= UI_FONT_MIN}
          title={`Smaller interface text (min ${UI_FONT_MIN}px)`}
          aria-label="Smaller interface text"
        >
          A−
        </button>
        <span className="os-num" title="Interface text size — Appearance → Font size">{fontPx}px</span>
        <button
          type="button"
          onClick={() => void updateAppearance({ fontSize: clampUiFont(fontPx + 1) })}
          disabled={fontPx >= UI_FONT_MAX}
          title={`Larger interface text (max ${UI_FONT_MAX}px)`}
          aria-label="Larger interface text"
        >
          A+
        </button>
      </div>

      {/* Material — a surface, not a colour; the swatch is what it does. */}
      <div ref={skinRef} className="os-pop-host" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <button
          type="button"
          className="os-iconbtn"
          onClick={() => setSkinOpen((v) => !v)}
          title="Surface material"
          aria-expanded={skinOpen}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'block',
              width: 14,
              height: 14,
              borderRadius: 4,
              border: '1px solid var(--hairline)',
              background: getSkin(skin).id === 'matte' ? 'var(--surface-100)' : 'var(--surface-300)',
            }}
          />
          <span style={{ fontSize: 11 }}>{getSkin(skin).name}</span>
        </button>
        {skinOpen && (
          <div
            className="card os-pop absolute left-0 top-9 p-1.5 w-[188px]"
            style={{ boxShadow: 'var(--os-shadow-lg)' }}
          >
            {SKINS.map((s) => (
              <button
                key={s.id}
                type="button"
                className="rail-item w-full"
                data-active={getSkin(skin).id === s.id ? 'true' : undefined}
                onClick={() => pickSkin(s.id)}
              >
                <span>{s.name}</span>
                <span className="os-num" style={{ marginInlineStart: 'auto', fontSize: 10 }}>
                  {s.nameFa}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <span className="tb-spacer" />

      <time className="tb-clock" dateTime={now.toISOString()} title="Local time" aria-label={`Local time: ${now.toLocaleTimeString()}`}>
        <span>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <small>{now.toLocaleDateString([], { month: 'short', day: '2-digit' })}</small>
      </time>

      <button type="button" className="os-iconbtn" onClick={() => openPalette()} title="Command palette (Ctrl+K)">
        <span style={{ fontSize: 11 }}>⌘K</span>
      </button>

      <button
        type="button"
        className="os-iconbtn"
        onClick={() => void toggleDevtools()}
        data-on={devtoolsOpen}
        title="Developer mode — open DevTools (logs live in Settings → Developer)"
      >
        <span style={{ fontSize: 11 }}>{devtoolsOpen ? 'DevTools ▾' : 'DevTools'}</span>
      </button>

      <span className="os-num" style={{ fontSize: 10, color: 'var(--surface-400)', marginInline: 4 }} title={`Applied theme: ${applied}`}>
        {!window.electronAPI && 'web preview'}
      </span>

      <div className="tb-win">
        <button type="button" data-role="minimize" onClick={() => void control('minimize')} title="Minimize" aria-label="Minimize">
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
        </button>
        <button
          type="button"
          data-role="maximize"
          onClick={() => void control('toggle-maximize')}
          title={maximized ? 'Restore' : 'Maximize'}
          aria-label={maximized ? 'Restore' : 'Maximize'}
        >
          {maximized ? (
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="2.6" y="1.4" width="7.4" height="7.4" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <rect x="1.4" y="3.4" width="7.4" height="7.4" rx="1.4" fill="var(--surface-50)" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="1.8" y="1.8" width="8.4" height="8.4" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          )}
        </button>
        <button type="button" data-role="close" onClick={() => void control('close')} title="Close" aria-label="Close">
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 2.6l6.8 6.8M9.4 2.6l-6.8 6.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
        </button>
      </div>
    </header>
  );
}
