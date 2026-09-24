import React from 'react';

// osGlyphs — one monochrome glyph vocabulary drawn three ways (Settings →
// Appearance → Icon set). DAEDALUS owns its own three pens, named for the tools
// of a drafting room rather than borrowed from any vendor's design language:
//   draft — 0.5 technical pen: square caps, miter joins, hairline geometry
//   round — round pen: softer joins, same weight (reads friendlier)
//   solid — marker: heavier stroke with a faint fill so it reads as a shape
//
// Honest note: these are drawn here, not an icon pack, so a set swap changes
// stroke geometry and fill — not a different metaphor. Legacy ids written by
// older versions ('nothing' | 'mac' | 'ios') still resolve through
// `normalizeIconSet`, so a saved setting never breaks the rail.
export type GlyphName =
  | 'dashboard' | 'projects' | 'design' | 'workspace3d'
  | 'agents' | 'chat' | 'teams' | 'knowledge'
  | 'tasks' | 'validation' | 'assets' | 'settings'
  | 'models' | 'mcp' | 'skills' | 'data' | 'permissions';

export type IconSetId = 'draft' | 'round' | 'solid';

/** Ids written by older versions — kept so a saved setting keeps working. */
const LEGACY_ICON_SETS: Record<string, IconSetId> = {
  nothing: 'draft',
  mac: 'round',
  ios: 'solid',
};

/** Accept any stored value (current, legacy, or garbage) → a valid set id. */
export function normalizeIconSet(id?: string): IconSetId {
  const key = String(id || '');
  if (key in ICON_STYLES) return key as IconSetId;
  return LEGACY_ICON_SETS[key] || DEFAULT_ICON_SET;
}

const P: Record<GlyphName, string[]> = {
  // square, grid-like geometry (built for the Nothing set, still readable in the others)
  dashboard: ['M4 13.5 12 5l8 8.5V20h-5.5v-5h-5v5H4z'],
  projects: ['M4 8.5h16V19H4z', 'M9 8.5V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5v2', 'M4 13h16'],
  design: ['M4 20V4h16v16z', 'M4 9h16M9 9v11'],
  workspace3d: ['M12 3.5 20 8v8l-8 4.5L4 16V8z', 'M4 8l8 4.5L20 8M12 12.5V20.5'],
  agents: ['M12 4v3', 'M5 20V9l7-4 7 4v11z', 'M9 13h6'],
  chat: ['M4 5.5h16v10H10l-6 4z'],
  teams: ['M8.5 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 'M15.5 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M3 19c.5-3 2.7-4.7 5.5-4.7S13.5 16 14 19', 'M15 17.3c.3-2 1.4-3.1 3-3.1 1.2 0 2.2.7 2.6 2'],
  knowledge: ['M4 5.5A2 2 0 0 1 6 3.5h13V18H6a2 2 0 0 0-2 2z', 'M18.5 18v2.5H6'],
  tasks: ['M4 6h16M4 12h16M4 18h10', 'M17.5 16.5l1.5 1.5 3-3.5'],
  validation: ['M12 3.5 19 6.5v5.5c0 4.2-2.9 7.3-7 8.5-4.1-1.2-7-4.3-7-8.5V6.5z', 'M9.3 12.1l2 2 3.5-4'],
  assets: ['M4 5.5h16v13H4z', 'M4 15l4.5-4.5 3.5 3.5 3-2.5L20 15', 'M15.5 9.5h.01'],
  settings: ['M4 8h9M17 8h3M4 16h4M12 16h8', 'M15 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0z', 'M10 16a2 2 0 1 0-4 0 2 2 0 0 0 4 0z'],
  models: ['M8 8h8v8H8z', 'M10.5 4v4M13.5 4v4M10.5 16v4M13.5 16v4M4 10.5h4M4 13.5h4M16 10.5h4M16 13.5h4'],
  mcp: ['M9 3.5v5M15 3.5v5', 'M6 8.5h12v3a6 6 0 0 1-12 0z', 'M12 17.5v3'],
  skills: ['M4 6l7-2.5 7 2.5-7 2.5z', 'M4 12l7 2.5 7-2.5', 'M4 16.5l7 2.5 7-2.5'],
  data: ['M12 4.2c3.6 0 6.5 1 6.5 2.3S15.6 8.8 12 8.8 5.5 7.8 5.5 6.5 8.4 4.2 12 4.2z', 'M5.5 6.5v11c0 1.3 2.9 2.3 6.5 2.3s6.5-1 6.5-2.3v-11', 'M5.5 12c0 1.3 2.9 2.3 6.5 2.3s6.5-1 6.5-2.3'],
  permissions: ['M12 4 5.5 6.5v5c0 3.6 2.6 6.3 6.5 7.5 3.9-1.2 6.5-3.9 6.5-7.5v-5z', 'M12 9.5v4'],
};

interface IconStyle {
  size: number;
  strokeWidth: number;
  linecap: 'round' | 'square';
  linejoin: 'round' | 'miter';
  fillOpacity: number;
}

export const ICON_STYLES: Record<IconSetId, IconStyle> = {
  // Technical pen (0.5): thin, square, no fill — the glyph is a drawing.
  draft: { size: 18, strokeWidth: 1.4, linecap: 'square', linejoin: 'miter', fillOpacity: 0 },
  // Round pen: same weight, fully round joins.
  round: { size: 18, strokeWidth: 1.6, linecap: 'round', linejoin: 'round', fillOpacity: 0 },
  // Marker: heavier stroke, faint fill so it reads as a solid shape.
  solid: { size: 19, strokeWidth: 1.8, linecap: 'round', linejoin: 'round', fillOpacity: 0.12 },
};

export const ICON_SETS: Array<{ id: IconSetId; name: string; nameFa: string; note: string }> = [
  { id: 'draft', name: 'Draft pen', nameFa: 'قلم فنی', note: '0.5 pen · square · hairline' },
  { id: 'round', name: 'Round pen', nameFa: 'قلم گرد', note: 'same weight, round joins' },
  { id: 'solid', name: 'Marker', nameFa: 'ماژیک', note: 'heavier pen, faintly filled' },
];

export const DEFAULT_ICON_SET: IconSetId = 'draft';

export function Glyph({ name, setId = DEFAULT_ICON_SET, className }: {
  name: GlyphName;
  setId?: string;
  className?: string;
}) {
  const style = ICON_STYLES[normalizeIconSet(setId)] || ICON_STYLES[DEFAULT_ICON_SET];
  return (
    <svg
      className={className}
      width={style.size}
      height={style.size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={style.strokeWidth}
      strokeLinecap={style.linecap}
      strokeLinejoin={style.linejoin}
      aria-hidden="true"
      focusable="false"
    >
      {P[name].map((d, i) => (
        <path key={i} d={d} fill={i === 0 ? 'currentColor' : 'none'} fillOpacity={i === 0 ? style.fillOpacity : 0} />
      ))}
    </svg>
  );
}
