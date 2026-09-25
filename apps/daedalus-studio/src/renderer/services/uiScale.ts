// uiScale — one authority for the interface scale (Appearance → font size).
//
// History of this control, because it is the reason the file exists: the slider
// wrote `appearance.fontSize` and nothing read it; a later pass published
// `--ui-font-size` on <html> and set `zoom` on #root. The variable had zero
// consumers and `zoom` on a 100vh shell is the wrong primitive — it does not
// re-resolve viewport units, so a large scale can clip the fixed shell.
//
// Electron ships the correct primitive: `webContents.setZoomFactor`, which
// rescales text AND layout together while keeping 100vh equal to the window.
// The web preview (no bridge) falls back to a root zoom so the control stays
// observable in a browser; both paths are the same function, so the value can
// never diverge between "what Settings says" and "what the interface does".
'use strict';

// 12–20. The top used to be 18, and a control that is already at its end reads
// as a broken control — the reported "the font size control does not work" was
// measured at exactly that state (chat 16px, interface 14→ max 18). One extra
// step each end keeps the range honest without letting a bad value clip the shell
// (20/14 = 1.43 × still inside the 0.8–1.5 guard in the main process).
export const UI_FONT_MIN = 12;
export const UI_FONT_MAX = 20;
export const UI_FONT_BASE = 14;

export function clampUiFont(px: unknown): number {
  const n = Math.round(Number(px));
  if (!Number.isFinite(n)) return UI_FONT_BASE;
  return Math.min(UI_FONT_MAX, Math.max(UI_FONT_MIN, n));
}

/** The zoom factor a pixel size maps to (14px is 1.0 — the designed size). */
export function scaleFor(px: unknown): number {
  return clampUiFont(px) / UI_FONT_BASE;
}

/** ---- chat text size (the chat body has a scale of its own) ---------------
 *  Persisted as appearance.chatFontSize. It lives here with the interface scale
 *  so the two controls read one authority, and the step is monotonic: A+ always
 *  grows the text. The old chat control cycled, so its A+ button shrank it. */
export type ChatFontSize = 'sm' | 'md' | 'lg' | 'xl';
export const CHAT_FONT_ORDER: ChatFontSize[] = ['sm', 'md', 'lg', 'xl'];
export const CHAT_FONT_PX: Record<ChatFontSize, number> = { sm: 12, md: 14, lg: 16, xl: 18 };

export function normalizeChatFont(v: unknown): ChatFontSize {
  return v === 'sm' || v === 'lg' || v === 'xl' ? v : 'md';
}

/** One step up (+1) or down (-1). Clamped at the ends: it never wraps. */
export function chatFontStep(scale: ChatFontSize, dir: -1 | 1): ChatFontSize {
  const i = CHAT_FONT_ORDER.indexOf(normalizeChatFont(scale)) + dir;
  return CHAT_FONT_ORDER[Math.min(CHAT_FONT_ORDER.length - 1, Math.max(0, i))];
}

/**
 * The shell fallback for the interface scale: a root `zoom` plus the
 * `--preview-zoom` the shell divides itself by, so a zoomed 100vh box still
 * fills the window. Used only when there is no page-zoom bridge, or when the
 * page zoom silently did not take.
 */
function applyShellScale(factor: number): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.style.setProperty('--preview-zoom', String(factor));
  root.style.zoom = String(factor);
  root.style.width = factor === 1 ? '' : 'calc(100vw / ' + factor + ')';
  root.style.height = factor === 1 ? '' : 'calc(100vh / ' + factor + ')';
}

/**
 * Applies the scale. Returns the factor the runtime actually accepted, so a
 * caller can report the real value instead of the one it asked for.
 */
export async function applyUiScale(px: unknown): Promise<number> {
  const factor = scaleFor(px);
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  if (api?.setUiZoom) {
    try {
      const before = typeof window !== 'undefined' ? window.innerWidth : 0;
      const applied = await api.setUiZoom(factor);
      // A real page zoom re-resolves the layout viewport. If the CSS-pixel
      // viewport did not move, the factor was ignored (a no-op IPC, a detached
      // window) and the shell path below is applied instead of leaving the
      // control dead. Any page zoom is undone first, so the two never stack.
      const took = factor === 1 || before === 0 || Math.abs(window.innerWidth - before) > 1;
      if (took) return typeof applied === 'number' && Number.isFinite(applied) ? applied : factor;
      try { await api.setUiZoom(1); } catch { /* nothing to undo */ }
    } catch {
      // Window gone (mid-close): fall through to the shell path, which cannot throw.
    }
  }
  applyShellScale(factor);
  return factor;
}
