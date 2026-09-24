// commands — the command-palette registry and its global hotkey.
//
// The palette is opened from three places (title bar button, Ctrl/⌘K anywhere,
// and any component that calls `openPalette()`), so the open/close state lives
// here instead of inside React. One module-level listener keeps that honest:
// registering twice replaces the previous opener rather than stacking them.
'use strict';
import { useEffect } from 'react';

let opener: (() => void) | null = null;

/** Ask the mounted palette to open. No-op when the palette is not mounted. */
export function openPalette(): void {
  opener?.();
}

export function closePalette(): void {
  closer?.();
}

let closer: (() => void) | null = null;

/** The palette registers itself as the single owner of the open state. */
export function registerPalette(handlers: { open: () => void; close: () => void }): () => void {
  opener = handlers.open;
  closer = handlers.close;
  return () => {
    if (opener === handlers.open) opener = null;
    if (closer === handlers.close) closer = null;
  };
}

/** True when the palette hotkey is pressed. Ctrl on Windows/Linux, ⌘ on macOS. */
export function isPaletteHotkey(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
}

/**
 * Mount the global hotkey. Kept as a hook so the shell owns exactly one
 * listener, and it never fires while the user is typing in a field that needs
 * Ctrl+K for something else.
 */
export function useGlobalPaletteKey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteHotkey(e)) return;
      e.preventDefault();
      openPalette();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
