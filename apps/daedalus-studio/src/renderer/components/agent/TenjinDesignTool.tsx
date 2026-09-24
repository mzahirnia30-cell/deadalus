import React, { useState } from 'react';
import { buildTenjinPlan, type TenjinPlan, type TenjinStep } from '../../services/tenjinPipeline';
import { TENJIN } from '../../services/tenjinData';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import { Button } from '../shared/Button';
import { useToast, Toast } from '../shared/Toast';

type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';
interface RunRecord { id: string; label: string; tool: string; status: StepStatus; snippet?: string }

function StepMark({ s }: { s: StepStatus }) {
  if (s === 'running') return <span className="loading-spinner !w-3.5 !h-3.5" />;
  const map: Record<string, [string, string]> = {
    done: ['\u25CF', 'text-success'], error: ['\u2715', 'text-error'],
    skipped: ['\u2014', 'text-surface-300'], pending: ['\u25CB', 'text-surface-300'],
  };
  const [ch, cls] = map[s];
  return <span className={'text-xs ' + cls}>{ch}</span>;
}

export function TenjinDesignTool() {
  const { toast, toasts, removeToast } = useToast();
  const [plan, setPlan] = useState<TenjinPlan | null>(null);
  const [bridge, setBridge] = useState<{ state: 'unknown' | 'up' | 'down'; latency?: number; error?: string }>({ state: 'unknown' });
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [records, setRecords] = useState<RunRecord[]>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const checkConnection = async () => {
    setChecking(true);
    setRunError(null);
    if (!window.electronAPI || window.electronAPI.bridgeAvailable === false) {
      const msg = 'Electron bridge unavailable in browser preview - run the installed DAEDALUS Studio desktop app to reach Revit.';
      setRunError(msg);
      setBridge({ state: 'down', error: msg });
      setChecking(false);
      return;
    }
    try {
      const tools = await window.electronAPI.listMCPTools('revit-mcp');
      try {
        const res = await window.electronAPI.testIntegration('revit', 8083);
        setBridge(res.connected
          ? { state: 'up', latency: res.latency }
          : { state: 'down', error: (res.error || 'no listener on 8083') + ' (' + tools.length + ' MCP tools)' });
      } catch (err) {
        setBridge({ state: 'down', error: err instanceof Error ? err.message : String(err) });
      }
      setRunError(null);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    }
    setChecking(false);
  };

  const generate = () => {
    const p = buildTenjinPlan();
    setPlan(p);
    setRecords(p.steps.map((s) => ({ id: s.id, label: s.label, tool: s.tool, status: 'pending' as StepStatus })));
    setLog([]);
    setRunError(null);
    toast.success('Tenjin plan: ' + p.steps.length + ' steps ready');
  };

  const execute = async () => {
    if (!plan || running) return;
    setRunning(true);
    setRunError(null);
    const recs = [...records];
    const lines: string[] = [];
    const stamp = () => new Date().toLocaleTimeString();
    lines.push('[' + stamp() + '] executing ' + plan.steps.length + ' steps against revit-mcp');
    for (let i = 0; i < plan.steps.length; i++) {
      const step = plan.steps[i];
      recs[i] = { ...recs[i], status: 'running' };
      setRecords([...recs]);
      try {
        const res = await window.electronAPI.callMCP('revit-mcp', step.tool, step.args);
        const snippet = (res.text || '').slice(0, 600);
        recs[i] = { ...recs[i], status: 'done', snippet };
        lines.push('[' + stamp() + '] OK ' + step.tool + ' -> ' + snippet.split(String.fromCharCode(10))[0].slice(0, 140));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        recs[i] = { ...recs[i], status: 'error', snippet: msg };
        for (let j = i + 1; j < plan.steps.length; j++) recs[j] = { ...recs[j], status: 'skipped' };
        lines.push('[' + stamp() + '] FAIL ' + step.tool + ' -> ' + msg.slice(0, 300));
        setRunError(msg);
        break;
      }
      setRecords([...recs]);
    }
    const done = recs.filter((r) => r.status === 'done').length;
    lines.push('[' + stamp() + '] finished: ' + done + '/' + plan.steps.length + ' steps completed');
    setLog(lines);
    setRunning(false);
    if (done === plan.steps.length) toast.success('Tenjin II rebuilt in Revit: all ' + plan.steps.length + ' steps OK');
  };

  const exportPlan = () => {
    if (!plan) return;
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tenjin-ii-revit-plan.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const p = plan;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Tenjin Business Center II - reference rebuild</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              ['Architect', TENJIN.project.architect],
              ['Location', TENJIN.project.location],
              ['Gross area', TENJIN.mass.grossAreaSqm.toLocaleString() + ' m2'],
              ['Massing', 'B2-F18 (' + TENJIN.mass.floorsAbove + ' floors + 2 basements)'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-surface-200 p-3">
                <div className="text-[11px] uppercase tracking-wide text-surface-300">{k}</div>
                <div className="text-sm text-surface-100 mt-0.5">{v}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {TENJIN.designMoves.map((m) => (
              <span key={m.id} className="text-xs rounded-full border border-surface-200 px-2.5 py-1 text-surface-200" title={m.detail}>{m.label}</span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={generate}>Generate Revit Plan</Button>
            <Button variant="secondary" onClick={checkConnection} loading={checking}>Check Revit Bridge</Button>
            <Button variant="secondary" onClick={execute} disabled={!p || running} loading={running}>Execute in Revit</Button>
            <Button variant="ghost" onClick={exportPlan} disabled={!p}>Export Plan JSON</Button>
            {bridge.state === 'up' && (
              <span className="text-xs text-success">&#9679; Revit bridge up{bridge.latency != null ? ' (' + bridge.latency + ' ms)' : ''}</span>
            )}
            {bridge.state === 'down' && (
              <span className="text-xs text-error">&#9679; bridge down: {bridge.error}</span>
            )}
          </div>
          <p className="text-xs text-surface-300 mt-3">
            Source: {TENJIN.project.source} - opened {TENJIN.project.opened} for client {TENJIN.project.client}.
            Rebuild is a schematic massing: verified program stack, footprint and level datums; carve-outs listed under the plan.
          </p>
        </CardContent>
      </Card>

      {p && (
        <Card>
          <CardHeader><CardTitle>Command plan ({p.steps.length} steps)</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-1.5">
              {records.map((r, i) => (
                <li key={r.id} className="flex items-start gap-2 text-sm">
                  <StepMark s={r.status} />
                  <span className="text-surface-100">{r.label}</span>
                  <span className="text-xs text-surface-300 ml-auto pl-3 text-right hidden md:block">{p.steps[i].detail}</span>
                </li>
              ))}
            </ol>
            {p.skipped.length > 0 && (
              <div className="mt-4 rounded-lg border border-warning/40 bg-warning/5 p-3">
                <div className="text-xs font-medium text-warning mb-1.5">Honest boundaries - not modeled (toolset limits):</div>
                <ul className="text-xs text-surface-200 space-y-1">
                  {p.skipped.map((sk) => <li key={sk.what}><span className="text-warning">&#9888;</span> {sk.what} - {sk.why}</li>)}
                </ul>
              </div>
            )}
            {runError && (
              <div className="mt-4 rounded-lg border border-error/40 bg-error/5 p-3 text-sm text-error">{runError}</div>
            )}
            {log.length > 0 && (
              <pre className="mt-4 max-h-56 overflow-auto rounded-lg bg-surface-900/60 border border-surface-200 p-3 text-[11px] leading-relaxed text-surface-200">{log.join(String.fromCharCode(10))}</pre>
            )}
          </CardContent>
        </Card>
      )}
      {toasts.map((t) => (
        <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />
      ))}
    </div>
  );
}
