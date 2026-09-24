import React, { useEffect, useState } from 'react';
import { useSettingsStore } from '../../stores/settingsStore';
import { ledgerSummary } from '../../services/cognition/tokenAccounting';
import { clampUiFont } from '../../services/uiScale';
import type { TokenSummary } from '../../services/cognition/dbClient';

// StatusBar — the one always-visible strip, and it is never padded with fake
// numbers: the provider/model come from the live settings store, the token and
// run counts come from the SQLite ledger (agent.db), and the version comes from
// the running app. Any value that cannot be read renders as "—", not as a 0
// that looks like a real measurement.
const fmt = (n: number): string => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));

export function StatusBar({ className }: { className?: string }) {
  const provider = useSettingsStore((s) => s.settings.aiProviders.find((p) => p.enabled && (p.models || []).some((m) => m.enabled)));
  const defaultModel = useSettingsStore((s) => s.settings.defaultModel);
  const fontPx = clampUiFont(useSettingsStore((s) => s.settings.appearance?.fontSize));
  const [summary, setSummary] = useState<TokenSummary | null>(null);
  const [version, setVersion] = useState<string>('');

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const s = await ledgerSummary();
      if (alive) setSummary(s);
    };
    void pull();
    const iv = window.setInterval(() => void pull(), 15000);
    return () => { alive = false; window.clearInterval(iv); };
  }, []);

  useEffect(() => {
    let alive = true;
    window.electronAPI
      ?.getSystemInfo()
      .then((info) => { if (alive && info?.appVersion) setVersion(info.appVersion); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const modelName = defaultModel || (provider ? (provider.models || []).find((m) => m.enabled)?.name : '') || '';
  const last24 = summary?.last24h;

  return (
    <div
      role="status"
      aria-label="Application status"
      className={
        'flex items-center gap-3 px-4 text-[11px] text-surface-500 bg-surface-100 os-hairline-t os-num shrink-0 ' +
        (className || '')
      }
      style={{ height: '26px' }}
    >
      <span className="flex items-center gap-1.5">
        <span className={'status-dot ' + (provider ? 'dot-ok' : 'dot-idle')} />
        <span>{provider ? provider.name : 'No provider'}</span>
      </span>
      <span className="truncate max-w-[220px] text-surface-400">{modelName || 'no model selected'}</span>

      <span className="flex-1" />

      <span title="LLM tokens metered in the last 24 hours (input / output) from agent.db">
        {last24 ? `24h · ${last24.runs} runs · ${fmt(last24.tin)} in / ${fmt(last24.tout)} out` : '24h · —'}
      </span>
      <span className="text-surface-300">|</span>
      <span title="Cumulative tokens recorded in the ledger">
        {summary ? `Σ ${fmt(summary.allTime.tin + summary.allTime.tout)} tok` : 'Σ —'}
      </span>
      <span className="text-surface-300">|</span>
      <span title="Interface text size — Appearance → Font size (applied as a real page-zoom factor)">UI {fontPx}px</span>
      <span className="text-surface-300">|</span>
      <span>v{version || '—'}</span>
    </div>
  );
}
