import React from 'react';
import { THEME_PACKS, SKINS, getSkin, type SkinId } from '../../services/themes';
import { ICON_SETS, Glyph, type IconSetId } from '../shared/osGlyphs';

// ThemePicker — three independent choices, shown as three independent rows:
//   SURFACE  (skin)   : Matte / Glass / Graphite — the material
//   ICONS    (set)    : the three DAEDALUS pens
//   TEXTURE  (theme)  : the 10 packs — the pattern + ramp
// Every option previews what it actually does; no hover lift, only a border and
// background transition, so the panel never jitters under the cursor.
export function ThemePicker({ open, onClose, activeId, activeSkin, activeIconSet, onPick, onPickSkin, onPickIconSet }: {
  open: boolean;
  onClose: () => void;
  activeId: string;
  activeSkin: SkinId;
  activeIconSet: IconSetId;
  onPick: (id: string) => void;
  onPickSkin: (id: SkinId) => void;
  onPickIconSet: (id: IconSetId) => void;
}) {
  if (!open) return null;
  const skin = getSkin(activeSkin);

  const swatchCls = (on: boolean) =>
    'rounded-[10px] border p-2 text-left transition-colors duration-150 ' +
    (on ? 'border-primary-400 bg-surface-100' : 'border-surface-200 hover:border-surface-300 hover:bg-surface-100');

  return (
    <div
      className="os-sheet absolute right-0 top-11 os-pop w-[324px] rounded-[18px] border border-surface-200 bg-surface-50 p-3"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="os-title">Appearance</span>
        <button className="os-iconbtn !h-7 !min-w-7" onClick={onClose} aria-label="Close appearance">✕</button>
      </div>

      {/* 1 — material */}
      <div className="os-caption mb-1.5">Surface — material of the interface</div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {SKINS.map((s) => (
          <button key={s.id} onClick={() => onPickSkin(s.id)} className={swatchCls(s.id === activeSkin)} title={s.note}>
            <span
              className="block w-full h-8 rounded-[7px] border border-black/10 mb-1.5"
              style={{
                background: s.id === 'matte' ? 'var(--surface-100)'
                  : s.id === 'glass' ? 'linear-gradient(135deg, rgba(255,255,255,.55), rgba(120,120,140,.25))'
                    : 'linear-gradient(135deg, var(--surface-300), var(--surface-400))',
              }}
            />
            <span className="block text-[11px] font-medium text-surface-800">{s.name}</span>
            <span className="block text-[10px] text-surface-400 leading-tight">{s.note}</span>
          </button>
        ))}
      </div>

      {/* 2 — icon set */}
      <div className="os-caption mb-1.5">Icon set — how the rail glyphs are drawn</div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {ICON_SETS.map((s) => (
          <button key={s.id} onClick={() => onPickIconSet(s.id)} className={swatchCls(s.id === activeIconSet)} title={s.note}>
            <span className="flex items-center justify-center gap-1.5 h-8 text-surface-800">
              <Glyph name="dashboard" setId={s.id} />
              <Glyph name="chat" setId={s.id} />
              <Glyph name="data" setId={s.id} />
            </span>
            <span className="block text-[11px] font-medium text-surface-800">{s.name}</span>
            <span className="block text-[10px] text-surface-400 leading-tight">{s.note}</span>
          </button>
        ))}
      </div>

      {/* 3 — texture pack */}
      <div className="os-caption mb-1.5">Texture — pattern &amp; ramp (works with any surface)</div>
      <div className="grid grid-cols-2 gap-2 max-h-[212px] os-scroll overflow-y-auto pr-0.5">
        {THEME_PACKS.map((t) => (
          <button key={t.id} onClick={() => onPick(t.id)} className={swatchCls(activeId === t.id)}>
            <span
              className="block w-full h-10 rounded-[7px] border border-black/10 mb-1.5"
              style={{ background: t.texture.surface }}
            />
            <span className="block text-[11px] font-medium text-surface-800">{t.nameFa}</span>
            <span className="block text-[10px] text-surface-400">{t.texture.name}</span>
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-[10px] text-surface-400">
        <span className="os-num">surface · {skin.id}</span>
        <span>·</span>
        <span className="os-num">icons · {activeIconSet}</span>
        <span>·</span>
        <span className="os-num">pack · {activeId}</span>
      </div>
    </div>
  );
}
