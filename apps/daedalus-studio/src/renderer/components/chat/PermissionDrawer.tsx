import React from 'react';
import { PowerSwitch } from './PowerSwitch';
import { PERMISSION_META, type PermissionKey, type PermissionState } from '../../services/permissions';

// PermissionDrawer — the 🛡 panel: one power switch per agent capability.
// This drawer is the consent surface; the agent's gates read the same state.
export function PermissionDrawer({
  open, onClose, perms, onChange,
}: {
  open: boolean;
  onClose: () => void;
  perms: PermissionState | null;
  onChange: (key: PermissionKey, value: boolean) => void;
}) {
  if (!open || !perms) return null;
  return (
    <div className="fixed inset-0 os-scrim" onClick={onClose}>
      <div className="absolute inset-0 bg-black/25 backdrop-drawer" />
      <aside
        className="absolute right-4 top-16 w-[340px] max-h-[80vh] overflow-y-auto rounded-2xl border border-surface-200 bg-surface-50 shadow-2xl drawer-in scrollbar-thin"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 bg-surface-50/95 backdrop-blur px-4 py-3 border-b border-surface-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-surface-900">🛡 مجوزهای ایجنت · Agent powers</h3>
            <p className="text-[11px] text-surface-500 mt-0.5">هر کلید یک توانایی است — خاموش یعنی ایجنت اصلاً تلاش نمی‌کند.</p>
          </div>
          <button onClick={onClose} className="text-surface-400 hover:text-surface-700 text-lg leading-none px-1">✕</button>
        </header>
        <div className="p-3 space-y-2">
          {PERMISSION_META.map((m) => (
            <div
              key={m.key}
              className={'rounded-xl border px-3 py-2.5 flex items-start justify-between gap-3 transition-colors ' +
                (perms[m.key]
                  ? m.danger ? 'border-error/40 bg-error/5' : 'border-primary-200 bg-primary-50'
                  : 'border-surface-200 bg-surface-100/50')}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-surface-900">{m.labelFa}</span>
                  <span className="text-[10px] uppercase tracking-wide text-surface-400">{m.labelEn}</span>
                  {m.danger && <span className="text-[10px] font-semibold text-error border border-error/40 rounded px-1">danger</span>}
                </div>
                <p className="text-[11px] text-surface-600 mt-1 leading-relaxed">{m.descFa}</p>
                <p className="text-[10px] text-surface-400 mt-0.5 leading-relaxed">{m.descEn}</p>
              </div>
              <div className="pt-1 shrink-0">
                <PowerSwitch
                  on={perms[m.key]}
                  danger={m.danger}
                  size="sm"
                  onChange={(v) => onChange(m.key, v)}
                  title={m.labelEn}
                />
              </div>
            </div>
          ))}
        </div>
        <footer className="px-4 py-2.5 border-t border-surface-200 text-[10px] text-surface-400">
          Everything the agent does with these powers appears live in the Run panel — nothing hidden.
        </footer>
      </aside>
    </div>
  );
}
