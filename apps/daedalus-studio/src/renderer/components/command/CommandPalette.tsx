import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { registerPalette, isPaletteHotkey } from '../../services/commands';
import { useSettingsStore } from '../../stores/settingsStore';
import { SKINS, applySkin, type SkinId } from '../../services/themes';
import { loadPermissions, savePermission, PERMISSION_META, type PermissionKey } from '../../services/permissions';

// CommandPalette — Ctrl/⌘K. Every entry performs a real action; there is no
// decorative row. Navigation covers all twelve routes, appearance writes the
// same settings the Settings page writes, machine access flips the real
// permission switches (each one is still a separate, persisted consent), and
// developer mode opens the actual DevTools window. A search with no hit says so.

interface Cmd {
  id: string;
  group: 'Navigate' | 'Act' | 'Appearance' | 'Access';
  title: string;
  keys?: string;
  run: () => void | Promise<void>;
}

const ROUTES: Array<{ path: string; label: string }> = [
  { path: '/', label: 'Dashboard' },
  { path: '/chat', label: 'Chat' },
  { path: '/projects', label: 'Projects' },
  { path: '/design', label: 'Design' },
  { path: '/workspace3d', label: '3D Workspace' },
  { path: '/agents', label: 'AI Agents' },
  { path: '/agent-teams', label: 'Agent Teams' },
  { path: '/tasks', label: 'Tasks' },
  { path: '/validation', label: 'Validation' },
  { path: '/knowledge', label: 'Knowledge' },
  { path: '/assets', label: 'Assets' },
  { path: '/settings', label: 'Settings' },
];

export function CommandPalette() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const updateAppearance = useSettingsStore((s) => s.updateAppearance);
  const density = useSettingsStore((s) => s.settings.appearance?.density) || 'comfort';
  const theme = useSettingsStore((s) => s.settings.appearance?.theme) || 'light';
  const skin = useSettingsStore((s) => s.settings.appearance?.skin) as SkinId | undefined;

  // The shell's hotkey and the title-bar button both come through here.
  useEffect(() => registerPalette({ open: () => setOpen(true), close: () => setOpen(false) }), []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSel(0);
      // Focus after the sheet paints, otherwise the input is not in the DOM yet.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands: Cmd[] = useMemo(() => {
    const nav: Cmd[] = ROUTES.map((r) => ({
      id: 'go:' + r.path,
      group: 'Navigate',
      title: 'Go to ' + r.label,
      keys: '↵',
      run: () => navigate(r.path),
    }));

    const acts: Cmd[] = [
      {
        id: 'act:attach-folder',
        group: 'Act',
        title: 'Attach a project folder',
        keys: '⌘F',
        run: async () => {
          try {
            await window.electronAPI?.pickFolder?.();
          } catch {
            // A refused picker is reported by the chat surface that requested it;
            // the palette must not invent a fake result.
          }
          navigate('/chat');
        },
      },
      {
        id: 'act:devtools',
        group: 'Act',
        title: 'Developer mode — toggle DevTools',
        keys: '⌘D',
        run: async () => {
          await window.electronAPI?.devtoolsToggle?.();
        },
      },
      {
        id: 'act:logs',
        group: 'Act',
        title: 'Open the startup & console log',
        run: () => navigate('/settings'),
      },
      {
        id: 'act:data',
        group: 'Act',
        title: 'Inspect runs, tokens and lessons',
        run: () => navigate('/agents'),
      },
    ];

    const appearance: Cmd[] = [
      {
        id: 'app:theme',
        group: 'Appearance',
        title: theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme',
        keys: '⌘T',
        run: () => updateAppearance({ theme: theme === 'dark' ? 'light' : 'dark' }),
      },
      ...(['comfort', 'compact', 'narrow'] as const).map((d) => ({
        id: 'app:density:' + d,
        group: 'Appearance' as const,
        title: `Density: ${d[0].toUpperCase() + d.slice(1)}${density === d ? ' (current)' : ''}`,
        run: () => updateAppearance({ density: d }),
      })),
      ...SKINS.map((s) => ({
        id: 'app:skin:' + s.id,
        group: 'Appearance' as const,
        title: `Surface: ${s.name} — ${s.note}`,
        run: () => {
          applySkin(s.id);
          return updateAppearance({ skin: s.id });
        },
      })),
    ];

    const access: Cmd[] = PERMISSION_META.map((p) => ({
      id: 'access:' + p.key,
      group: 'Access' as const,
      title: `Toggle permission: ${p.labelEn}`,
      run: async () => {
        const current = await loadPermissions();
        await savePermission(p.key as PermissionKey, !current[p.key as PermissionKey]);
      },
    }));

    return [...nav, ...acts, ...appearance, ...access].filter((c) => !('hidden' in c));
    // `skin` is unused directly but its change must re-render the list labels.
  }, [navigate, updateAppearance, theme, density, skin]);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.title.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    if (sel >= hits.length) setSel(0);
  }, [hits.length, sel]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (isPaletteHotkey(e)) {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSel((s) => Math.min(s + 1, Math.max(0, hits.length - 1)));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSel((s) => Math.max(0, s - 1));
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const cmd = hits[sel];
        if (!cmd) return;
        setOpen(false);
        void cmd.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, hits, sel]);

  if (!open) return null;

  let lastGroup = '';

  return (
    <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="pal-scrim" onClick={() => setOpen(false)} />
      <div className="pal-sheet">
        <div className="pal-head">
          <span className="os-num" style={{ fontSize: 11, color: 'var(--surface-400)' }}>
            ⌘K
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSel(0);
            }}
            placeholder="Search a route, a switch, a surface, or an action…"
            aria-label="Command search"
          />
          <span className="pill">esc</span>
        </div>

        <div className="pal-list">
          {hits.length === 0 && <div className="pal-empty">Nothing matches “{query}”. No command ran.</div>}
          {hits.map((c, i) => {
            const header = c.group !== lastGroup ? <span className="pal-group">{c.group}</span> : null;
            lastGroup = c.group;
            return (
              <React.Fragment key={c.id}>
                {header}
                <button
                  type="button"
                  className="pal-item"
                  data-sel={i === sel ? 'true' : undefined}
                  onMouseEnter={() => setSel(i)}
                  onClick={() => {
                    setOpen(false);
                    void c.run();
                  }}
                >
                  <span className="grow">{c.title}</span>
                  {c.keys && <span className="k os-num">{c.keys}</span>}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
