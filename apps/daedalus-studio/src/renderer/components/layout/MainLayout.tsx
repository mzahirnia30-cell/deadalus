import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { TitleBar } from './TitleBar';
import { CommandPalette } from '../command/CommandPalette';
import { useGlobalPaletteKey } from '../../services/commands';

// MainLayout — the fixed-viewport shell: title bar, rail, content, status bar.
// `h-screen w-screen flex flex-col overflow-hidden` here plus `min-h-0` on every
// flex level means the window itself can never scroll: long pages scroll inside
// their own pane (`.os-scroll`), and the system scrollbar is hidden by CSS so
// the surface stays clean without losing the gesture.
export function MainLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useGlobalPaletteKey();

  return (
    <div
      className="flex flex-col overflow-hidden bg-surface-50"
      // Viewport-sized through the preview-compensated units: `--preview-zoom` is 1
      // under Electron, where the interface scale is a real page-zoom factor.
      style={{ width: 'calc(100vw / var(--preview-zoom, 1))', height: 'calc(100vh / var(--preview-zoom, 1))' }}
    >
      <TitleBar />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        />

        {/* Content pane — the only scroller in the shell, and it is invisible. */}
        <main className="os-scroll flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden bg-surface-50">
          <Outlet />
        </main>
      </div>

      <StatusBar />
      <CommandPalette />
    </div>
  );
}
