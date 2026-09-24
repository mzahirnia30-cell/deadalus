// Theme packs are texture-first. The accent ramp is still available for
// semantic controls, but each pack now owns the visual surface treatment.
// `applyThemePack` writes CSS variables consumed by `globals.css`.
'use strict';

export interface ThemeTexture {
  name: string;
  /** CSS background-image used by the app shell and picker preview. */
  surface: string;
  /** Variant used when the light/dark class changes. */
  surfaceDark: string;
  /** A denser pattern for the chat/hero backdrop. */
  hero: string;
}

export interface ThemePack {
  id: string;
  name: string;
  nameFa: string;
  /** Three small accent samples, not the theme identity. */
  swatch: [string, string, string];
  ramp: Record<'50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900', string>;
  glow: [string, string, string];
  texture: ThemeTexture;
  dark?: boolean;
}

export const DEFAULT_THEME_ID = 'mono';

const grid = (size: string, line: string) =>
  `linear-gradient(${line} 1px, transparent 1px),linear-gradient(90deg, ${line} 1px, transparent 1px)`;

// The CSS variables carry the actual pattern; this keeps the service
// independent from Tailwind and lets the picker render the same texture.
export const THEME_PACKS: ThemePack[] = [
  {
    id: 'mono',
    name: 'Mono Grid',
    nameFa: 'شبکه تک‌رنگ',
    swatch: ['#111111', '#737373', '#d4d4d4'],
    ramp: { 50: '#f5f5f5', 100: '#e5e5e5', 200: '#d4d4d4', 300: '#a3a3a3', 400: '#737373', 500: '#404040', 600: '#292929', 700: '#1f1f1f', 800: '#171717', 900: '#0a0a0a' },
    glow: ['rgba(17,17,17,0.08)', 'rgba(115,115,115,0.08)', 'rgba(212,212,212,0.12)'],
    texture: {
      name: 'Fine blueprint grid',
      surface: `linear-gradient(rgba(17,17,17,0.035) 1px, transparent 1px),linear-gradient(90deg, rgba(17,17,17,0.035) 1px, transparent 1px)`,
      surfaceDark: `linear-gradient(rgba(255,255,255,0.055) 1px, transparent 1px),linear-gradient(90deg, rgba(255,255,255,0.055) 1px, transparent 1px)`,
      hero: `radial-gradient(circle at 20% 20%, rgba(17,17,17,0.08), transparent 28%),${grid('24px', 'rgba(17,17,17,0.08)')}`,
    },
  },
  {
    id: 'paper',
    name: 'Paper Grain',
    nameFa: 'بافت کاغذ',
    swatch: ['#f7f3ea', '#c8bda8', '#7a6f5d'],
    ramp: { 50: '#fbf9f4', 100: '#f7f3ea', 200: '#eee6d8', 300: '#d8cbb6', 400: '#b9a98e', 500: '#8f7f68', 600: '#756854', 700: '#5d5142', 800: '#443a2f', 900: '#28221a' },
    glow: ['rgba(122,111,93,0.12)', 'rgba(200,189,168,0.12)', 'rgba(122,111,93,0.08)'],
    texture: {
      name: 'Warm paper grain',
      surface: `radial-gradient(rgba(122,111,93,0.08) 1px, transparent 1px),radial-gradient(rgba(122,111,93,0.05) 1px, transparent 1px)`,
      surfaceDark: `radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px),radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)`,
      hero: `radial-gradient(circle at 75% 15%, rgba(122,111,93,0.16), transparent 30%),radial-gradient(rgba(122,111,93,0.08) 1px, transparent 1px)`,
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    nameFa: 'گرافیت',
    swatch: ['#111827', '#374151', '#9ca3af'],
    ramp: { 50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1f2937', 900: '#0f172a' },
    glow: ['rgba(55,65,81,0.14)', 'rgba(148,163,184,0.12)', 'rgba(15,23,42,0.1)'],
    texture: {
      name: 'Micro crosshatch',
      surface: `linear-gradient(45deg, rgba(17,24,39,0.035) 25%, transparent 25%),linear-gradient(-45deg, rgba(17,24,39,0.035) 25%, transparent 25%)`,
      surfaceDark: `linear-gradient(45deg, rgba(226,232,240,0.05) 25%, transparent 25%),linear-gradient(-45deg, rgba(226,232,240,0.05) 25%, transparent 25%)`,
      hero: `linear-gradient(135deg, rgba(15,23,42,0.14), transparent 32%),${grid('18px', 'rgba(148,163,184,0.12)')}`,
    },
  },
  {
    id: 'concrete',
    name: 'Concrete',
    nameFa: 'بتن',
    swatch: ['#d6d3d1', '#a8a29e', '#57534e'],
    ramp: { 50: '#fafaf9', 100: '#f5f5f4', 200: '#e7e5e4', 300: '#d6d3d1', 400: '#a8a29e', 500: '#78716c', 600: '#57534e', 700: '#44403c', 800: '#292524', 900: '#1c1917' },
    glow: ['rgba(87,83,78,0.1)', 'rgba(168,162,158,0.12)', 'rgba(214,211,209,0.12)'],
    texture: {
      name: 'Cast concrete',
      surface: `radial-gradient(circle at 18% 22%, rgba(87,83,78,0.08), transparent 18%),radial-gradient(circle at 82% 76%, rgba(87,83,78,0.06), transparent 22%),radial-gradient(rgba(87,83,78,0.04) 1px, transparent 1px)`,
      surfaceDark: `radial-gradient(circle at 18% 22%, rgba(255,255,255,0.06), transparent 18%),radial-gradient(circle at 82% 76%, rgba(255,255,255,0.04), transparent 22%),radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)`,
      hero: `radial-gradient(circle at 30% 30%, rgba(87,83,78,0.12), transparent 26%),radial-gradient(circle at 70% 65%, rgba(87,83,78,0.08), transparent 24%)`,
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    nameFa: 'شفق',
    swatch: ['#0071e3', '#34c759', '#5ac8fa'],
    ramp: { 50: '#f0f7ff', 100: '#e0f0ff', 200: '#baddff', 300: '#7cc0ff', 400: '#3698ff', 500: '#0071e3', 600: '#0058b3', 700: '#004485', 800: '#003060', 900: '#001d3d' },
    glow: ['rgba(90,200,250,0.12)', 'rgba(52,199,89,0.10)', 'rgba(0,113,227,0.10)'],
    texture: {
      name: 'Atmospheric waves',
      surface: `radial-gradient(circle at 12% 18%, rgba(0,113,227,0.08), transparent 24%),radial-gradient(circle at 88% 72%, rgba(52,199,89,0.07), transparent 26%),linear-gradient(120deg, transparent 48%, rgba(90,200,250,0.08) 50%, transparent 52%)`,
      surfaceDark: `radial-gradient(circle at 12% 18%, rgba(90,200,250,0.12), transparent 24%),radial-gradient(circle at 88% 72%, rgba(52,199,89,0.1), transparent 26%),linear-gradient(120deg, transparent 48%, rgba(90,200,250,0.1) 50%, transparent 52%)`,
      hero: `radial-gradient(45% 38% at 15% 10%, rgba(90,200,250,0.18), transparent 70%),radial-gradient(42% 38% at 85% 85%, rgba(52,199,89,0.13), transparent 72%)`,
    },
  },
  {
    id: 'midnight',
    name: 'Midnight Blueprint',
    nameFa: 'نقشه نیمه‌شب',
    swatch: ['#0f172a', '#38bdf8', '#818cf8'],
    ramp: { 50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e' },
    glow: ['rgba(56,189,248,0.13)', 'rgba(129,140,248,0.12)', 'rgba(15,23,42,0.12)'],
    texture: {
      name: 'Deep blueprint',
      surface: `linear-gradient(rgba(15,23,42,0.04) 1px, transparent 1px),linear-gradient(90deg, rgba(15,23,42,0.04) 1px, transparent 1px),radial-gradient(circle at 80% 10%, rgba(56,189,248,0.08), transparent 24%)`,
      surfaceDark: `linear-gradient(rgba(125,211,252,0.08) 1px, transparent 1px),linear-gradient(90deg, rgba(125,211,252,0.08) 1px, transparent 1px),radial-gradient(circle at 80% 10%, rgba(56,189,248,0.12), transparent 24%)`,
      hero: `radial-gradient(44% 40% at 80% 12%, rgba(56,189,248,0.16), transparent 70%),${grid('26px', 'rgba(125,211,252,0.10)')}`,
    },
  },
  {
    id: 'terra',
    name: 'Terra',
    nameFa: 'خاک',
    swatch: ['#7c2d12', '#c2410c', '#f97316'],
    ramp: { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 300: '#fdba74', 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12' },
    glow: ['rgba(249,115,22,0.12)', 'rgba(194,65,12,0.1)', 'rgba(124,45,18,0.1)'],
    texture: {
      name: 'Terracotta strata',
      surface: `linear-gradient(0deg, transparent 49%, rgba(194,65,12,0.05) 50%, transparent 51%),linear-gradient(90deg, transparent 49%, rgba(194,65,12,0.04) 50%, transparent 51%),radial-gradient(circle at 70% 25%, rgba(249,115,22,0.08), transparent 25%)`,
      surfaceDark: `linear-gradient(0deg, transparent 49%, rgba(253,186,116,0.06) 50%, transparent 51%),linear-gradient(90deg, transparent 49%, rgba(253,186,116,0.05) 50%, transparent 51%),radial-gradient(circle at 70% 25%, rgba(249,115,22,0.12), transparent 25%)`,
      hero: `radial-gradient(circle at 70% 20%, rgba(249,115,22,0.14), transparent 27%),linear-gradient(0deg, transparent 48%, rgba(194,65,12,0.08) 50%, transparent 52%)`,
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    nameFa: 'جنگل',
    swatch: ['#14532d', '#16a34a', '#86efac'],
    ramp: { 50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 300: '#86efac', 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', 900: '#14532d' },
    glow: ['rgba(34,197,94,0.12)', 'rgba(134,239,172,0.1)', 'rgba(20,83,45,0.1)'],
    texture: {
      name: 'Leaf weave',
      surface: `radial-gradient(circle at 20% 20%, rgba(22,163,74,0.06), transparent 12%),radial-gradient(circle at 80% 70%, rgba(20,83,45,0.07), transparent 16%),linear-gradient(135deg, transparent 48%, rgba(34,197,94,0.06) 50%, transparent 52%)`,
      surfaceDark: `radial-gradient(circle at 20% 20%, rgba(134,239,172,0.08), transparent 12%),radial-gradient(circle at 80% 70%, rgba(34,197,94,0.08), transparent 16%),linear-gradient(135deg, transparent 48%, rgba(134,239,172,0.08) 50%, transparent 52%)`,
      hero: `radial-gradient(circle at 20% 18%, rgba(134,239,172,0.13), transparent 25%),radial-gradient(circle at 82% 75%, rgba(22,163,74,0.12), transparent 28%)`,
    },
  },
  {
    id: 'sand',
    name: 'Sand',
    nameFa: 'ماسه',
    swatch: ['#a16207', '#ca8a04', '#fef3c7'],
    ramp: { 50: '#fefce8', 100: '#fef9c3', 200: '#fef08a', 300: '#fde047', 400: '#facc15', 500: '#eab308', 600: '#ca8a04', 700: '#a16207', 800: '#854d0e', 900: '#713f12' },
    glow: ['rgba(234,179,8,0.12)', 'rgba(161,98,7,0.1)', 'rgba(254,249,195,0.12)'],
    texture: {
      name: 'Sunlit sand',
      surface: `radial-gradient(rgba(161,98,7,0.06) 1px, transparent 1px),radial-gradient(circle at 70% 30%, rgba(234,179,8,0.08), transparent 24%)`,
      surfaceDark: `radial-gradient(rgba(254,249,195,0.06) 1px, transparent 1px),radial-gradient(circle at 70% 30%, rgba(234,179,8,0.1), transparent 24%)`,
      hero: `radial-gradient(circle at 70% 25%, rgba(234,179,8,0.14), transparent 28%),radial-gradient(rgba(161,98,7,0.05) 1px, transparent 1px)`,
    },
  },
  {
    id: 'violet',
    name: 'Violet Field',
    nameFa: 'میدان بنفش',
    swatch: ['#6d28d9', '#a78bfa', '#f0abfc'],
    ramp: { 50: '#faf5ff', 100: '#f3e8ff', 200: '#e9d5ff', 300: '#d8b4fe', 400: '#c084fc', 500: '#a855f7', 600: '#9333ea', 700: '#7e22ce', 800: '#6b21a8', 900: '#581c87' },
    glow: ['rgba(168,85,247,0.12)', 'rgba(192,132,252,0.1)', 'rgba(88,28,135,0.1)'],
    texture: {
      name: 'Topographic field',
      surface: `radial-gradient(circle at 20% 70%, rgba(109,40,217,0.06), transparent 18%),radial-gradient(circle at 80% 20%, rgba(167,139,250,0.08), transparent 22%),linear-gradient(115deg, transparent 48%, rgba(167,139,250,0.07) 50%, transparent 52%)`,
      surfaceDark: `radial-gradient(circle at 20% 70%, rgba(192,132,252,0.08), transparent 18%),radial-gradient(circle at 80% 20%, rgba(167,139,250,0.1), transparent 22%),linear-gradient(115deg, transparent 48%, rgba(192,132,252,0.08) 50%, transparent 52%)`,
      hero: `radial-gradient(circle at 80% 18%, rgba(167,139,250,0.15), transparent 28%),radial-gradient(circle at 18% 75%, rgba(109,40,217,0.12), transparent 25%)`,
    },
  },
];

/* ---- Material skins --------------------------------------------------------
   A theme pack decides the *texture and ramp*; a skin decides the *surface
   material*. They compose: any pack works under any skin. Matte = flat with
   hairlines and a dot matrix, Glass = translucent blur, Graphite = opaque.
   The skin also owns the accent that the rail's active glyph is drawn with. */
export type SkinId = 'matte' | 'glass' | 'graphite';

/** Ids written by older versions — kept so a saved setting keeps working. */
const LEGACY_SKINS: Record<string, SkinId> = { nothing: 'matte' };

/** Accept any stored value (current, legacy, or garbage) → a valid skin id. */
export function normalizeSkin(id?: string): SkinId {
  const key = String(id || '');
  if (SKINS.some((s) => s.id === key)) return key as SkinId;
  return LEGACY_SKINS[key] || DEFAULT_SKIN_ID;
}

export interface Skin {
  id: SkinId;
  name: string;
  nameFa: string;
  note: string;
  accent: string;
}

export const SKINS: Skin[] = [
  { id: 'matte', name: 'Matte', nameFa: 'مات', note: 'flat · hairlines · dot matrix', accent: '#d71921' },
  { id: 'glass', name: 'Glass', nameFa: 'شیشه‌ای', note: 'translucent blur', accent: '#0a84ff' },
  { id: 'graphite', name: 'Graphite', nameFa: 'گرافیتی', note: 'opaque, no blur', accent: '#8e8e93' },
];

export const DEFAULT_SKIN_ID: SkinId = 'matte';

export function getSkin(id?: string): Skin {
  const wanted = normalizeSkin(id);
  return SKINS.find((s) => s.id === wanted) ?? SKINS[0];
}

/** Apply a skin to the document (idempotent; safe to call on every render). */
export function applySkin(id?: string): Skin {
  const skin = getSkin(id);
  const root = document.documentElement;
  root.setAttribute('data-skin', skin.id);
  root.dataset.skin = skin.id;
  document.body?.setAttribute('data-skin', skin.id);
  root.style.setProperty('--os-accent', skin.accent);
  return skin;
}

export function getTheme(id?: string): ThemePack {
  return THEME_PACKS.find((theme) => theme.id === id) ?? THEME_PACKS[0];
}

/** Apply a pack's variables to the document root (idempotent). */
export function applyThemePack(id: string | undefined): ThemePack {
  const pack = getTheme(id);
  const root = document.documentElement;
  root.setAttribute('data-theme', pack.id);
  const vars: Array<[string, string]> = [];
  for (const step of ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'] as const) {
    vars.push(['--primary-' + step, pack.ramp[step]]);
  }
  vars.push(
    ['--glow-a', pack.glow[0]],
    ['--glow-b', pack.glow[1]],
    ['--glow-c', pack.glow[2]],
    ['--theme-texture', pack.texture.surface],
    ['--theme-texture-dark', pack.texture.surfaceDark],
    ['--theme-hero', pack.texture.hero],
  );
  for (const [key, value] of vars) root.style.setProperty(key, value);
  return pack;
}
