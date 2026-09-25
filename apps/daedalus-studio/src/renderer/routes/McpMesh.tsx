import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/shared/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/shared/Card';
import { useToast, ToastContainer } from '../components/shared/Toast';
import { setChatDraft } from '../services/meshHandoff';
import type {
  McpChainExtract, McpChainReport, McpChainStep, McpProbe, McpTrafficEvent,
} from '../types/electron';

// McpMesh — the interactive space for the MCP fleet. Three promises, each backed
// by a real call in the main process:
//   1. the board shows what is true (resolved command, live state, real stderr),
//   2. the explorer calls one tool for real and shows its raw answer,
//   3. the chain runner passes one server's output into the next server's input,
//      so the fleet is usable as a fleet and not as eight separate windows.
// Nothing here is simulated: a dead server says why, and a refused call is shown
// with the server's own words.

type Row = Awaited<ReturnType<NonNullable<Window['electronAPI']['mcpListServers']>>>[number];

interface ToolInfo { name: string; description?: string }

/** A chain row as edited: arguments stay TEXT until run time, so a half-typed
 *  JSON object is visible instead of being silently dropped. */
interface ChainDraft {
  server: string;
  tool: string;
  argsText: string;
  extract: McpChainExtract;
}

const EXTRACTS: McpChainExtract[] = ['text', 'json', 'lines', 'first-line'];

/** Draft → the real step array. Throws on invalid JSON, naming the step. */
function toSteps(drafts: ChainDraft[]): McpChainStep[] {
  return drafts.filter((d) => d.server && d.tool).map((d, i) => {
    const text = d.argsText.trim();
    if (!text) return { server: d.server, tool: d.tool, args: {}, extract: d.extract };
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return { server: d.server, tool: d.tool, args: parsed, extract: d.extract };
    } catch {
      throw new Error('Step ' + (i + 1) + ' arguments are not valid JSON.');
    }
  });
}

function api() {
  return typeof window !== 'undefined' && window.electronAPI?.bridgeAvailable !== false ? window.electronAPI : null;
}

/** One status dot per server state — the board's whole vocabulary. */
function state(row: Row | undefined, probe: McpProbe | undefined): { key: string; label: string; tone: string } {
  if (!row) return { key: 'unknown', label: 'not in the registry', tone: 'text-surface-400' };
  if (row.running) return { key: 'running', label: probe?.ok ? `running · ${probe.tools.length} tools` : 'running', tone: 'text-success' };
  if (probe && !probe.ok) return { key: 'dead', label: 'cannot start', tone: 'text-error' };
  if (!row.enabled) return { key: 'off', label: 'switched off', tone: 'text-surface-400' };
  return { key: 'ready', label: 'ready', tone: 'text-primary-600' };
}

export function McpMesh() {
  const navigate = useNavigate();
  const { toast, toasts, removeToast } = useToast();

  const [rows, setRows] = useState<Row[]>([]);
  const [probes, setProbes] = useState<Record<string, McpProbe>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fleetBusy, setFleetBusy] = useState<'' | 'probe' | 'repair' | 'stop'>('');

  const [toolServer, setToolServer] = useState('');
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [toolsError, setToolsError] = useState<string | null>(null);
  const [toolName, setToolName] = useState('');
  const [toolArgs, setToolArgs] = useState('{}');
  const [toolResult, setToolResult] = useState<{ ok: boolean; text: string; ms: number } | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  const [chain, setChain] = useState<ChainDraft[]>([{ server: '', tool: '', argsText: '', extract: 'json' }]);
  const [chainReport, setChainReport] = useState<McpChainReport | null>(null);
  const [chainBusy, setChainBusy] = useState(false);
  const [chainTools, setChainTools] = useState<Record<string, ToolInfo[]>>({});

  const [traffic, setTraffic] = useState<McpTrafficEvent[]>([]);
  const toolsCache = useRef<Record<string, ToolInfo[]>>({});

  const refresh = useCallback(async () => {
    const a = api();
    if (!a?.mcpListServers) { setLoading(false); return; }
    try {
      setRows(await a.mcpListServers());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read the MCP registry');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Live JSON-RPC console: every spawn, request, answer and exit lands here, so
  // "it does nothing" always has a visible reason.
  useEffect(() => {
    const a = api();
    const off = a?.onMcpTraffic?.((e) => setTraffic((t) => [e, ...t].slice(0, 150)));
    return () => { if (typeof off === 'function') off(); };
  }, []);

  const loadTools = useCallback(async (server: string): Promise<ToolInfo[]> => {
    const a = api();
    if (!a?.listMCPTools) return [];
    if (toolsCache.current[server]) return toolsCache.current[server];
    const list = await a.listMCPTools(server);
    toolsCache.current[server] = list;
    return list;
  }, []);

  // The explorer follows the selected server; a refusal is shown as-is.
  useEffect(() => {
    if (!toolServer) { setTools([]); setToolsError(null); return; }
    let alive = true;
    setToolsError(null);
    void loadTools(toolServer)
      .then((list) => { if (alive) { setTools(list); setToolName(list[0]?.name || ''); } })
      .catch((err) => { if (alive) { setTools([]); setToolsError(err instanceof Error ? err.message : String(err)); } });
    return () => { alive = false; };
  }, [toolServer, loadTools]);

  const probeOne = useCallback(async (id: string) => {
    const a = api();
    if (!a?.mcpProbe) return;
    setBusyId(id);
    try {
      const p = await a.mcpProbe(id);
      setProbes((prev) => ({ ...prev, [id]: p }));
      toolsCache.current = {};
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Probe failed');
    } finally {
      setBusyId(null);
    }
  }, [refresh, toast]);

  const allProbes = useMemo(() => Object.values(probes), [probes]);
  const working = allProbes.filter((p) => p.ok).length;
  const toolTotal = allProbes.reduce((n, p) => n + p.tools.length, 0);

  const probeFleet = useCallback(async () => {
    const a = api();
    if (!a?.mcpProbeAll) return;
    setFleetBusy('probe');
    try {
      const list = await a.mcpProbeAll();
      setProbes(Object.fromEntries(list.map((p) => [p.id, p])));
      toolsCache.current = {};
      await refresh();
      const ok = list.filter((p) => p.ok).length;
      const dead = list.filter((p) => !p.ok);
      if (dead.length) toast.info(`${ok} server(s) answering · ${dead.length} not: ${dead.map((d) => d.id).join(', ')}`);
      else toast.success(`All ${ok} server(s) answering — ${list.reduce((n, p) => n + p.tools.length, 0)} tools`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fleet probe failed');
    } finally {
      setFleetBusy('');
    }
  }, [refresh, toast]);

  const repair = useCallback(async () => {
    const a = api();
    if (!a?.mcpRepair) return;
    setFleetBusy('repair');
    try {
      const r = await a.mcpRepair();
      toolsCache.current = {};
      await refresh();
      if (r.enabled.length) toast.success(`Enabled ${r.enabled.length}: ${r.enabled.join(', ')}`);
      const skipped = r.skipped.filter((s) => !r.enabled.includes(s.id));
      if (!r.enabled.length) toast.info('No server answered on this machine — nothing was enabled behind your back.');
      else if (skipped.length) toast.info(`Left as-is: ${skipped.map((s) => s.id).join(', ')}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Repair failed');
    } finally {
      setFleetBusy('');
    }
  }, [refresh, toast]);

  const startServer = useCallback(async (id: string) => {
    const a = api();
    if (!a?.mcpStart) return;
    setBusyId(id);
    try {
      await a.mcpStart(id);
      await probeOne(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Start failed');
      setBusyId(null);
    }
  }, [probeOne, toast]);

  const stopServer = useCallback(async (id: string) => {
    const a = api();
    if (!a?.mcpStop) return;
    setBusyId(id);
    try {
      await a.mcpStop(id);
      toolsCache.current = {};
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Stop failed');
    } finally {
      setBusyId(null);
    }
  }, [refresh, toast]);

  const toggle = useCallback(async (row: Row) => {
    const a = api();
    if (!a?.mcpToggleServer) return;
    setBusyId(row.id);
    try {
      await a.mcpToggleServer(row.id, !row.enabled);
      toolsCache.current = {};
      await refresh();
      if (!row.enabled) void probeOne(row.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setBusyId(null);
    }
  }, [probeOne, refresh, toast]);

  const runTool = useCallback(async () => {
    const a = api();
    if (!a?.callMCP || !toolServer || !toolName) return;
    let parsed: unknown = {};
    try {
      parsed = toolArgs.trim() ? JSON.parse(toolArgs) : {};
    } catch {
      setToolResult({ ok: false, text: 'Arguments are not valid JSON — fix them and run again.', ms: 0 });
      return;
    }
    setToolBusy(true);
    const at = Date.now();
    try {
      const res = await a.callMCP(toolServer, toolName, parsed);
      setToolResult({ ok: true, text: res.text, ms: Date.now() - at });
    } catch (err) {
      setToolResult({ ok: false, text: err instanceof Error ? err.message : String(err), ms: Date.now() - at });
    } finally {
      setToolBusy(false);
      await refresh();
    }
  }, [refresh, toolArgs, toolName, toolServer]);

  const chainServerChange = useCallback(async (index: number, server: string) => {
    setChain((prev) => prev.map((s, i) => (i === index ? { ...s, server, tool: '' } : s)));
    if (!server) return;
    try {
      const list = await loadTools(server);
      setChainTools((prev) => ({ ...prev, [server]: list }));
      setChain((prev) => prev.map((s, i) => (i === index ? { ...s, server, tool: list[0]?.name || '' } : s)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not list tools for ' + server);
    }
  }, [loadTools, toast]);

  const runChain = useCallback(async () => {
    const a = api();
    if (!a?.mcpChain) return;
    setChainBusy(true);
    setChainReport(null);
    try {
      const report = await a.mcpChain(toSteps(chain));
      setChainReport(report);
      if (report.ok) toast.success(`Chain OK — ${report.steps.length} step(s) in ${report.ms}ms`);
      else toast.error(report.error || 'Chain stopped');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chain failed');
    } finally {
      setChainBusy(false);
      await refresh();
    }
  }, [chain, refresh, toast]);

  const handOff = useCallback(() => {
    let steps: McpChainStep[];
    try {
      steps = toSteps(chain);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chain is not valid JSON.');
      return;
    }
    const text = 'اجرای این زنجیرهٔ MCP با ابزار mcp_chain (هر گام ورودی‌اش را از گام قبل می‌گیرد):\n' +
      JSON.stringify(steps, null, 2) +
      '\nنتیجه را عیناً گزارش کن و اگر گامی شکست خورد، خطای همان سرور را بگو.';
    setChatDraft(text);
    navigate('/chat');
  }, [chain, navigate, toast]);

  const enabledServers = rows.filter((r) => r.enabled);

  return (
    <div className="page">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-surface-900">MCP Mesh</h1>
          <p className="text-surface-500 mt-1 max-w-2xl">
            One board for the whole fleet: what each server really runs, how many tools it really has, and a chain
            runner that feeds one server&apos;s output into the next. Nothing is simulated — a dead server shows its own error.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void repair()} loading={fleetBusy === 'repair'}>Repair fleet</Button>
          <Button size="sm" onClick={() => void probeFleet()} loading={fleetBusy === 'probe'}>Probe all</Button>
          <Button
            size="sm"
            variant="ghost"
            loading={fleetBusy === 'stop'}
            onClick={() => { void (async () => {
              setFleetBusy('stop');
              try { await api()?.mcpStopAll?.(); toolsCache.current = {}; await refresh(); } finally { setFleetBusy(''); }
            })(); }}
          >
            Stop all
          </Button>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Fleet</CardTitle>
          <span className="os-num text-xs text-surface-400">
            {working}/{allProbes.length ? allProbes.length : rows.length} answering · {toolTotal} tools measured
          </span>
        </CardHeader>
        <CardContent>
          {loading && <p className="text-sm text-surface-500">Reading the registry…</p>}
          {!loading && !rows.length && (
            <p className="text-sm text-surface-500">
              No MCP server resolves on this machine. The board lists a server only when its entry point exists.
            </p>
          )}
          <div className="space-y-2">
            {rows.map((row) => {
              const probe = probes[row.id];
              const st = state(row, probe);
              return (
                <div key={row.id} className="rounded-xl border border-surface-200 bg-surface-50 px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={'dot status-dot ' + st.tone} aria-hidden="true" />
                    <span className="font-mono text-sm text-surface-900">{row.id}</span>
                    {row.builtin && <span className="text-[10px] uppercase tracking-wide text-surface-400">built-in</span>}
                    <span className={'text-xs ' + st.tone}>{st.label}</span>
                    <span className="flex-1" />
                    <span className="os-num text-[11px] text-surface-400">
                      {probe ? `${probe.ms}ms` : row.toolCount != null ? `${row.toolCount} tools` : 'not probed'}
                    </span>
                    <Button size="sm" variant="ghost" loading={busyId === row.id} onClick={() => void (row.running ? stopServer(row.id) : startServer(row.id))}>
                      {row.running ? 'Stop' : 'Start'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void probeOne(row.id)}>Probe</Button>
                    <Button size="sm" variant="ghost" onClick={() => void toggle(row)}>{row.enabled ? 'Disable' : 'Enable'}</Button>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-surface-500 break-all" title={row.command + ' ' + row.args.join(' ')}>
                    {row.command} {row.args.join(' ')}
                    {row.cwd ? <span className="text-surface-400"> · cwd {row.cwd}</span> : null}
                  </div>
                  {probe && !probe.ok && (
                    <div className="mt-1.5 rounded-lg border border-error/25 bg-error/5 px-2 py-1.5 text-[11px] text-error">
                      {probe.error}
                      {probe.stderrTail.length > 0 && (
                        <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-[10px] text-error/80">{probe.stderrTail.slice(-4).join('\n')}</pre>
                      )}
                    </div>
                  )}
                  {probe?.ok && (
                    <div className="mt-1.5 text-[11px] text-surface-500 break-words">
                      {probe.tools.length} tools: {probe.tools.slice(0, 10).join(', ')}{probe.tools.length > 10 ? ' …' : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Tool explorer</CardTitle>
            <span className="text-xs text-surface-400">one real call, its raw answer</span>
          </CardHeader>
          <CardContent>
            <label className="block text-xs font-medium text-surface-600 mb-1">Server</label>
            <select
              className="w-full rounded-lg bg-surface-100 border border-surface-300 px-3 py-2 text-sm"
              value={toolServer}
              onChange={(e) => setToolServer(e.target.value)}
            >
              <option value="">— pick a server —</option>
              {enabledServers.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}
            </select>

            {toolsError && <div className="mt-2 rounded-lg border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs text-warning">{toolsError}</div>}

            {toolServer && !toolsError && (
              <>
                <label className="block text-xs font-medium text-surface-600 mt-3 mb-1">Tool ({tools.length})</label>
                <select
                  className="w-full rounded-lg bg-surface-100 border border-surface-300 px-3 py-2 text-sm"
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                >
                  {tools.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                </select>
                {tools.find((t) => t.name === toolName)?.description && (
                  <p className="mt-1 text-[11px] text-surface-500">{tools.find((t) => t.name === toolName)?.description}</p>
                )}
                <label className="block text-xs font-medium text-surface-600 mt-3 mb-1">Arguments (JSON)</label>
                <textarea
                  rows={4}
                  value={toolArgs}
                  onChange={(e) => setToolArgs(e.target.value)}
                  className="w-full rounded-lg bg-surface-100 border border-surface-300 px-3 py-2 font-mono text-xs"
                />
                <div className="mt-2 flex items-center gap-2">
                  <Button size="sm" loading={toolBusy} onClick={() => void runTool()} disabled={!toolName}>Run tool</Button>
                  <Button size="sm" variant="ghost" onClick={() => setToolArgs('{}')}>Reset args</Button>
                </div>
                {toolResult && (
                  <div className={'mt-2 rounded-lg border px-2 py-1.5 text-xs ' + (toolResult.ok ? 'border-surface-200 bg-surface-50' : 'border-error/25 bg-error/5 text-error')}>
                    <div className="os-num text-[10px] text-surface-400">{toolResult.ms}ms</div>
                    <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap text-[11px]">{toolResult.text}</pre>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Chain runner</CardTitle>
            <span className="text-xs text-surface-400">step N feeds step N+1</span>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {chain.map((step, i) => (
                <div key={i} className="rounded-xl border border-surface-200 bg-surface-50 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="os-num text-[11px] text-surface-400">{i + 1}</span>
                    <span className="flex-1" />
                    {chain.length > 1 && (
                      <button
                        type="button"
                        className="text-[11px] text-surface-400 hover:text-error"
                        onClick={() => setChain((prev) => prev.filter((_, j) => j !== i))}
                      >
                        remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5">
                    <select
                      className="rounded-lg bg-surface-100 border border-surface-300 px-2 py-1.5 text-xs"
                      value={step.server}
                      onChange={(e) => void chainServerChange(i, e.target.value)}
                    >
                      <option value="">— server —</option>
                      {enabledServers.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}
                    </select>
                    <select
                      className="rounded-lg bg-surface-100 border border-surface-300 px-2 py-1.5 text-xs"
                      value={step.tool}
                      onChange={(e) => setChain((prev) => prev.map((s, j) => (j === i ? { ...s, tool: e.target.value } : s)))}
                    >
                      <option value="">— tool —</option>
                      {(chainTools[step.server] || toolsCache.current[step.server] || []).map((t) => (
                        <option key={t.name} value={t.name}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                    <textarea
                      rows={2}
                      value={step.argsText}
                      onChange={(e) => setChain((prev) => prev.map((s, j) => (j === i ? { ...s, argsText: e.target.value } : s)))}
                      placeholder='{"prompt": "villa 250m2"} — use {{prev.text}} to bind the previous step'
                      className="rounded-lg bg-surface-100 border border-surface-300 px-2 py-1.5 font-mono text-[11px]"
                    />
                    <select
                      className="rounded-lg bg-surface-100 border border-surface-300 px-2 py-1.5 text-xs"
                      value={step.extract || 'text'}
                      onChange={(e) => setChain((prev) => prev.map((s, j) => (j === i ? { ...s, extract: e.target.value as McpChainExtract } : s)))}
                    >
                      {EXTRACTS.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setChain((prev) => [...prev, { server: '', tool: '', argsText: '', extract: 'text' }])}>
                  + Add step
                </Button>
                <Button size="sm" loading={chainBusy} onClick={() => void runChain()} disabled={!chain.some((s) => s.server && s.tool)}>
                  Run chain
                </Button>
                <Button size="sm" variant="ghost" onClick={handOff} disabled={!chain.some((s) => s.server && s.tool)}>
                  Send to chat
                </Button>
              </div>

              {chainReport && (
                <div className="rounded-xl border border-surface-200 bg-surface-50 px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className={'text-xs font-medium ' + (chainReport.ok ? 'text-success' : 'text-error')}>
                      {chainReport.ok ? 'chain completed' : 'chain stopped'}
                    </span>
                    <span className="os-num text-[11px] text-surface-400">{chainReport.ms}ms</span>
                  </div>
                  {chainReport.error && <p className="mt-1 text-[11px] text-error">{chainReport.error}</p>}
                  <div className="mt-2 space-y-1.5">
                    {chainReport.steps.map((s) => (
                      <details key={s.index} className="rounded-lg border border-surface-200 bg-surface-100/60 px-2 py-1.5">
                        <summary className="cursor-pointer text-[11px] text-surface-600">
                          <span className={s.ok ? 'text-success' : 'text-error'}>{s.ok ? 'ok' : 'fail'}</span>{' '}
                          <span className="font-mono">{s.server}.{s.tool}</span> · {s.ms}ms
                        </summary>
                        <pre className="mt-1 max-h-52 overflow-auto whitespace-pre-wrap text-[11px] text-surface-700">
                          {s.error || s.text.slice(0, 4000)}
                        </pre>
                      </details>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Live JSON-RPC traffic</CardTitle>
          <span className="os-num text-xs text-surface-400">{traffic.length} event(s)</span>
        </CardHeader>
        <CardContent>
          {!traffic.length && <p className="text-sm text-surface-500">No traffic yet in this session — probe a server or run a tool.</p>}
          {traffic.length > 0 && (
            <div className="os-scroll max-h-64 overflow-y-auto rounded-lg border border-surface-200 bg-surface-50 px-2 py-1.5">
              {traffic.map((e, i) => (
                <div key={i} className="flex items-center gap-2 py-0.5 font-mono text-[11px]">
                  <span className="os-num text-surface-400">{new Date(e.at).toLocaleTimeString()}</span>
                  <span className={'w-10 ' + (e.dir === 'exit' ? 'text-error' : e.ok === false ? 'text-error' : e.ok === true ? 'text-success' : 'text-primary-600')}>{e.dir}</span>
                  <span className="text-surface-700">{e.server}</span>
                  <span className="text-surface-500 truncate">{e.method}{e.detail ? ' · ' + e.detail : ''}{e.ms != null ? ' · ' + e.ms + 'ms' : ''}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
