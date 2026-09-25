import React from 'react';
import { clsx } from 'clsx';
import { useLocation, useNavigate } from 'react-router-dom';
import { Glyph, DEFAULT_ICON_SET, normalizeIconSet, type GlyphName, type IconSetId } from '../shared/osGlyphs';
import { useSettingsStore } from '../../stores/settingsStore';
import { loadPermissions, type PermissionState } from '../../services/permissions';

// Sidebar — the rail, drawn in DAEDALUS's own language: 34 px rows like a
// drawing register, hairline groups, and an active marker built from the app's
// own dot-matrix mark (`.rail-item[data-active]::before` in shell.css). Items
// are grouped so the eye can rest — Studio work first, agents, then the machine.
interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  glyph: GlyphName;
  path: string;
}

const GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Work',
    items: [
      { id: 'dashboard', label: 'Dashboard', glyph: 'dashboard', path: '/' },
      { id: 'chat', label: 'Chat', glyph: 'chat', path: '/chat' },
      { id: 'projects', label: 'Projects', glyph: 'projects', path: '/projects' },
      { id: 'design', label: 'Design', glyph: 'design', path: '/design' },
      { id: 'workspace3d', label: '3D Workspace', glyph: 'workspace3d', path: '/workspace3d' },
    ],
  },
  {
    title: 'Agents',
    items: [
      { id: 'agents', label: 'AI Agents', glyph: 'agents', path: '/agents' },
      { id: 'agent-teams', label: 'Agent Teams', glyph: 'teams', path: '/agent-teams' },
      { id: 'tasks', label: 'Tasks', glyph: 'tasks', path: '/tasks' },
      // The MCP fleet lives one click from the agents: the mesh is where a server
      // is switched on, probed and chained, so it belongs in this group.
      { id: 'mcp', label: 'MCP Mesh', glyph: 'mcp', path: '/mcp' },
    ],
  },
  {
    title: 'Knowledge',
    items: [
      { id: 'knowledge', label: 'Knowledge', glyph: 'knowledge', path: '/knowledge' },
      { id: 'assets', label: 'Assets', glyph: 'assets', path: '/assets' },
    ],
  },
];

export function Sidebar({ collapsed = false, onToggleCollapse }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  // The glyph set is a real setting (Settings → Appearance); legacy ids resolve.
  const iconSet: IconSetId = normalizeIconSet(
    useSettingsStore((s) => (s.settings.appearance as { iconSet?: string })?.iconSet)
  );
  const [perms, setPerms] = React.useState<PermissionState | null>(null);

  // The foot of the rail reports machine access honestly: the count comes from
  // the persisted permission state, and an unreadable state shows nothing
  // rather than a reassuring zero.
  React.useEffect(() => {
    let alive = true;
    loadPermissions()
      .then((p) => { if (alive) setPerms(p); })
      .catch(() => { if (alive) setPerms(null); });
    return () => { alive = false; };
  }, [location.pathname]);

  const isActive = (path: string) => (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path));

  const onCount = perms ? Object.values(perms).filter(Boolean).length : null;
  const total = perms ? Object.keys(perms).length : null;

  const item = (it: NavItem) => {
    const active = isActive(it.path);
    return (
      <button
        key={it.id}
        type="button"
        onClick={() => navigate(it.path)}
        className={clsx('rail-item', collapsed && 'justify-center')}
        data-active={active ? 'true' : undefined}
        title={collapsed ? it.label : undefined}
        aria-current={active ? 'page' : undefined}
      >
        <Glyph name={it.glyph} setId={iconSet} />
        {!collapsed && <span>{it.label}</span>}
      </button>
    );
  };

  return (
    <aside
      className={clsx('rail os-scroll', collapsed && 'w-[64px]')}
      style={collapsed ? { width: 64 } : undefined}
      aria-label="Primary"
    >
      <nav className="flex-1 min-h-0 overflow-y-auto os-scroll py-1" aria-label="Sections">
        {GROUPS.map((g) => (
          <React.Fragment key={g.title}>
            {!collapsed && <div className="rail-group">{g.title}</div>}
            {g.items.map(item)}
          </React.Fragment>
        ))}
      </nav>

      <div className="rail-foot">
        {item({ id: 'settings', label: 'Settings', glyph: 'settings', path: '/settings' })}
        {!collapsed && (
          <div className="rail-group" style={{ padding: '6px 12px 2px' }}>
            Machine access
          </div>
        )}
        <button
          type="button"
          className="rail-item w-full"
          onClick={() => navigate('/chat')}
          title="Machine access is granted per capability in the chat's shield drawer"
        >
          <span
            className="dot"
            data-live={onCount ? 'true' : undefined}
            aria-hidden="true"
          />
          {!collapsed && (
            <>
              <span style={{ fontSize: 12 }}>Permissions</span>
              <span className="os-num">{onCount !== null ? `${onCount}/${total}` : '—'}</span>
            </>
          )}
        </button>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rail-item w-full justify-center"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg
              width={15}
              height={15}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}
            >
              <path d="M14 6 8 12l6 6" />
            </svg>
          </button>
        )}
      </div>
    </aside>
  );
}
