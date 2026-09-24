import React, { useState } from 'react';
import { buildRevitPlan, type RevitPlan } from '../../services/revitPipeline';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import { Button } from '../shared/Button';
import { Input } from '../shared/Input';
import { useToast, Toast } from '../shared/Toast';
import { saveDeliverable, revealFile } from '../../services/exportService';

type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';
interface RunRecord { id: string; label: string; tool: string; status: StepStatus; snippet?: string }

const EXAMPLE = 'A two-storey private villa for a family of five on a 400 m2 urban lot. Open-plan living, home office, courtyard, 3 bedrooms. Contemporary style with brick and concrete.';

function StepMark({ s }: { s: StepStatus }) {
  if (s === 'running') return <span className="loading-spinner !w-3.5 !h-3.5" />;
  const map: Record<string, [string, string]> = {
    done: ['●', 'text-success'], error: ['✕', 'text-error'],
    skipped: ['—', 'text-surface-300'], pending: ['○', 'text-surface-300'],
  };
  const [ch, cls] = map[s];
  return <span className={'text-xs ' + cls}>{ch}</span>;
}

export function RevitDesignTool() {
  const { toast, toasts, removeToast } = useToast();
  const [brief, setBrief] = useState(EXAMPLE);
  const [siteInfo, setSiteInfo] = useState('');
  const [plan, setPlan] = useState<RevitPlan | null>(null);
  const [toolCount, setToolCount] = useState<number | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);
  const [bridge, setBridge] = useState<{ state: 'unknown' | 'up' | 'down'; latency?: number; error?: string }>({ state: 'unknown' });
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [records, setRecords] = useState<RunRecord[]>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const checkConnection = async () => {
    setChecking(true);
    setToolError(null);
    if (!window.electronAPI || window.electronAPI.bridgeAvailable === false) {
      const msg = 'Electron bridge unavailable in browser preview - run the installed DAEDALUS Studio desktop app to reach Revit.';
      setToolError(msg);
      setBridge({ state: 'down', error: msg });
      setChecking(false);
      return;
    }
    try {
      const tools = await window.electronAPI.listMCPTools('revit-mcp');
      setToolCount(tools.length);
      if (tools.length === 0) setToolError('Server answered but reported zero tools.');
    } catch (err) {
      setToolError(err instanceof Error ? err.message : String(err));
    }
    try {
      const res = await window.electronAPI.testIntegration('revit', 8083);
      setBridge(res.connected ? { state: 'up', latency: res.latency } : { state: 'down', error: res.error || 'no listener on 8083' });
    } catch (err) {
      setBridge({ state: 'down', error: err instanceof Error ? err.message : String(err) });
    }
    setChecking(false);
  };

  const handleGenerate = () => {
    if (!brief.trim()) return;
    try {
      const p = buildRevitPlan(brief, { siteInfo: siteInfo.trim() || undefined });
      setPlan(p);
      setRecords(p.steps.map((s) => ({ id: s.id, label: s.label, tool: s.tool, status: 'pending' as StepStatus })));
      setRunError(null);
      toast.success('Revit command plan generated');
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Plan generation failed');
    }
  };

  const handleExecute = async () => {
    if (!plan) return;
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
    if (done === plan.steps.length) toast.success('All Revit steps executed');
  };

  const exportJson = async () => {
    if (!plan) return;
    const res = await saveDeliverable({
      defaultFilename: 'daedalus-revit-plan.json',
      content: JSON.stringify({ brief, plan }, null, 2),
      kind: 'json',
    });
    if (res.saved && res.path) { toast.success('Saved: ' + res.path); await revealFile(res.path); }
    else if (res.error) toast.error(res.error);
  };

  const exportLog = async () => {
    if (!log.length) return;
    const res = await saveDeliverable({ defaultFilename: 'daedalus-revit-run.md', content: log.join(String.fromCharCode(10)), kind: 'markdown' });
    if (res.saved && res.path) { toast.success('Saved: ' + res.path); await revealFile(res.path); }
    else if (res.error) toast.error(res.error);
  };

  const bridgeBadge = bridge.state === 'up'
    ? <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-success/10 text-success">{'plugin listening on 8083 (' + (bridge.latency ?? 0) + ' ms)'}</span>
    : bridge.state === 'down'
      ? <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-error/10 text-error">not reachable - open Revit 2026 with a project</span>
      : <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-surface-100 text-surface-500">not checked</span>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          actions={
            <Button variant="secondary" size="sm" onClick={checkConnection} loading={checking}>
              {checking ? 'Checking...' : 'Check Connection'}
            </Button>
          }
        >
          <CardTitle>Revit Bridge</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2 text-sm text-surface-600">
            <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-surface-100 text-surface-600">
              MCP tools: {toolCount === null ? 'unchecked' : toolCount + ' available'}
            </span>
            {bridgeBadge}
          </div>
          {toolError && (
            <p className="text-xs text-warning mt-2" role="alert">{toolError}</p>
          )}
          <p className="text-xs text-surface-400 mt-3 leading-relaxed">
            DAEDALUS drives Autodesk Revit 2026 through the mcp-servers-for-revit bridge: MCP server (Node)
            talks WebSocket to the plugin inside Revit on port 8083. Tool check only needs the Node server;
            executing needs Revit open on a project with the plugin loaded (check the ribbon for the mcp-servers-for-revit tab).
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Brief to Revit</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-1">Project brief</label>
              <textarea
                className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 placeholder-surface-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all min-h-[90px]"
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </div>
            <Input label="Site information (optional)" placeholder="e.g. 20x20 m urban lot" value={siteInfo} onChange={(e) => setSiteInfo(e.target.value)} />
            <div className="flex items-center gap-3 flex-wrap">
              <Button onClick={handleGenerate} disabled={!brief.trim()}>Generate Revit Command Plan</Button>
              {plan && !running && <Button onClick={handleExecute}>Execute in Revit</Button>}
              {plan && <Button variant="secondary" size="sm" onClick={exportJson}>Export Plan JSON</Button>}
              {log.length > 0 && <Button variant="secondary" size="sm" onClick={exportLog}>Export Run Log</Button>}
            </div>
            {runError && (
              <div className="p-3 bg-error/5 border border-error/20 rounded-lg text-sm text-error" role="alert">
                {runError}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {plan && (
        <Card>
          <CardHeader>
            <CardTitle>Revit Command Plan</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-surface-500">
              <span className="inline-block px-2 py-0.5 rounded bg-surface-100 text-surface-600">{plan.meta.buildingType}</span>
              <span className="inline-block px-2 py-0.5 rounded bg-surface-100 text-surface-600">
                {(plan.meta.footprintMM.w / 1000).toFixed(1)} x {(plan.meta.footprintMM.l / 1000).toFixed(1)} m footprint
              </span>
              <span className="inline-block px-2 py-0.5 rounded bg-surface-100 text-surface-600">{plan.meta.floors} storeys at {plan.meta.storeyHeightMM / 1000} m</span>
              <span className="inline-block px-2 py-0.5 rounded bg-surface-100 text-surface-600">{plan.meta.targetAreaM2} m2 gross</span>
            </div>

            <ul className="space-y-1.5 mb-4">
              {records.map((r) => (
                <li key={r.id} className="flex items-start gap-2 text-sm">
                  <span className="mt-1"><StepMark s={r.status} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-surface-800">
                      <span className="font-mono text-xs text-surface-400 mr-2">{r.tool}</span>
                      {r.label}
                    </p>
                    {r.status === 'error' && r.snippet && (
                      <p className="text-xs text-error whitespace-pre-wrap mt-1 break-words">{r.snippet.slice(0, 400)}</p>
                    )}
                    {r.status === 'done' && r.snippet && (
                      <p className="text-xs text-surface-400 whitespace-pre-wrap mt-1 break-words">{r.snippet.slice(0, 240)}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {plan.skipped.length > 0 && (
              <div className="p-3 bg-warning/5 border border-warning/30 rounded-lg text-xs text-warning mb-4">
                <p className="font-medium mb-1">Honest boundary - not executed:</p>
                {plan.skipped.map((sk, i) => (
                  <p key={i}>- {sk.what}: {sk.why}</p>
                ))}
              </div>
            )}

            {log.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2">Execution log</p>
                <pre className="whitespace-pre-wrap font-mono text-xs text-surface-600 bg-surface-50 rounded-lg p-3 max-h-64 overflow-y-auto scrollbar-thin">
                  {log.join(String.fromCharCode(10))}
                </pre>
              </div>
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
