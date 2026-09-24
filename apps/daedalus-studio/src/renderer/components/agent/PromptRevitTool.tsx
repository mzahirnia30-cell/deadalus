import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import { Button } from '../shared/Button';
import { useToast, Toast } from '../shared/Toast';
import { rememberDesign, recallDesigns, bestForPrompt, loadMemory, type MemoryEntry } from '../../services/agentMemory';

// Mirrors revit-design-mcp tool results (src/index.js). Exported so the
// chat agent router can reuse the exact shape.
export interface ParsedSpec { lang: string; type: string; areaM2: number | null; siteAreaM2: number | null; floors: number | null; rooms: string[] }
export interface Critique { scores: { compactness: number; daylight: number; circulation: number; programFit: number; overall: number }; notes: Array<{ fa: string; en: string }> }
export interface ExecStep { id: string; label: string; tool: string; items?: number; detail?: string; args?: { data?: unknown[] } }
/** Architectural summary block emitted by revit-design-mcp (v1.3). */
export interface ConceptSummary {
  perFloor: Array<{ levelFa: string; levelEn: string; net: number; circ: number; gross: number; efficiency: number }>;
  totals: { net: number; circ: number; gross: number; efficiency: number; rooms: number };
  programMix: Array<{ key: string; name: string; nameFa: string; count: number; unitArea: number; totalArea: number; pctGfa: number }>;
  core: { stairs: number; elevators: number; shaftFootprintM: string | null; noteFa: string; noteEn: string };
  spans: { x: number; y: number; verdictFa: string; verdictEn: string };
  facadeParams: { glazingPct: number; noteFa: string; noteEn: string };
  zoningNote: { fa: string; en: string };
  /**
   * Where the brief and the design disagree (requested area below the program's
   * minimum, rooms scaled down to fit). Rendered before the scores: an engine that
   * silently reshapes the ask is worse than one that says what it changed.
   */
  conflicts?: Array<{ fa: string; en: string }>;
}
export interface DesignResult {
  parsed: ParsedSpec;
  concept: {
    variant: string; variantName: { fa: string; en: string };
    facade: { key: string; fa: string; en: string };
    envelopeM: { w: number; d: number }; floorsCount: number; floorHeightM: number;
    grid: { xCount: number; yCount: number; spacingX: number; spacingY: number };
    perFloor: Array<{ level: string; levelFa: string; rooms: Array<{ name: string; nameFa: string; area: number; x: number; y: number; w: number; h: number }> }>;
    critique: Critique;
    summary?: ConceptSummary | null;
    honesty: { layout: string; units: string };
  };
  plan: { meta: { envelopeM: { w: number; d: number }; floors: number; floorHeightM: number; totalSteps: number }; steps: Array<{ id: string; label: string; tool: string; items: number; detail: string }> };
  executableSteps?: ExecStep[];
  svgs?: string[];
}

type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';
interface RunRecord { id: string; label: string; tool: string; status: StepStatus; snippet?: string }

const EXAMPLES: Array<{ label: string; prompt: string; seed: number }> = [
  { label: 'ویلا ۲۵۰ متری', prompt: 'یک ویلا دوطبقه 250 متر با 3 اتاق خواب و استخر', seed: 7 },
  { label: 'مدرسه ۸۰۰ متری', prompt: 'مدرسه دو طبقه 800 متر مربع با 8 کلاس و سالن ورزشی', seed: 12 },
  { label: 'Office 1200 sqm', prompt: 'modern 2-storey office building 1200 sqm with 12 conference rooms and glass facade', seed: 3 },
  { label: 'هتل شهری', prompt: 'هتل 6 طبقه با 40 اتاق و رستوران روی زمین 1000 متر', seed: 5 },
];

function StepMark({ s }: { s: StepStatus }) {
  if (s === 'running') return <span className="loading-spinner !w-3.5 !h-3.5" />;
  const map: Record<string, [string, string]> = {
    done: ['●', 'text-success'], error: ['✕', 'text-error'],
    skipped: ['—', 'text-surface-300'], pending: ['○', 'text-surface-300'],
  };
  const [ch, cls] = map[s];
  return <span className={'text-xs ' + cls}>{ch}</span>;
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-surface-200 w-24 shrink-0">{label}</span>
      <div className="h-1.5 flex-1 rounded-full bg-surface-100 overflow-hidden">
        <div className="h-full rounded-full bg-accent transition-all duration-500 ease-out" style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
      </div>
      <span className="text-[11px] tabular-nums text-surface-200 w-9 text-right">{value}</span>
    </div>
  );
}

export function PromptRevitTool() {
  const { toast, toasts, removeToast } = useToast();
  const [prompt, setPrompt] = useState(EXAMPLES[0].prompt);
  const [seed, setSeed] = useState(7);
  const [result, setResult] = useState<DesignResult | null>(null);
  const [designing, setDesigning] = useState(false);
  const [iterating, setIterating] = useState(false);
  const [iteration, setIteration] = useState<{ best: number; tried: Array<{ seed: number; overall: number; variant: string }> } | null>(null);
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const [designError, setDesignError] = useState<string | null>(null);
  const [floorIdx, setFloorIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [records, setRecords] = useState<RunRecord[]>([]);
  const [runError, setRunError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [bridge, setBridge] = useState<{ state: 'unknown' | 'up' | 'down'; error?: string }>({ state: 'unknown' });
  const logRef = useRef<HTMLPreElement | null>(null);

  const bridgeReady = bridge.state === 'up';

  // Load design memory on mount.
  useEffect(() => { void loadMemory().then(setMemory); }, []);

  const recordMemory = useCallback(async (p: string, s: number, r: DesignResult) => {
    const net = r.concept.perFloor.reduce((acc, f) => acc + f.rooms.reduce((a, x) => a + x.area, 0), 0);
    await rememberDesign({
      prompt: p, seed: s, variant: r.concept.variant, facade: r.concept.facade.key,
      overall: r.concept.critique.scores.overall, envelope: r.concept.envelopeM,
      floors: r.concept.floorsCount, netM2: Math.round(net), at: new Date().toISOString(),
    });
    setMemory(recallDesigns(8));
  }, []);

  // Auto-iterate: try N seeds, keep the winner. Honest: all N are real runs.
  const autoIterate = useCallback(async (p: string, rounds = 5) => {
    setIterating(true); setDesignError(null); setIteration(null); setRecords([]); setRunError(null);
    const tried: Array<{ seed: number; overall: number; variant: string }> = [];
    try {
      let best: DesignResult | null = null;
      let bestSeed = 0;
      for (let k = 0; k < rounds; k++) {
        const s = 7 + k * 13;
        const res = await window.electronAPI.callMCP('revit-design-mcp', 'design_from_prompt', { prompt: p, seed: s });
        const parsed = JSON.parse(res.text || '{}') as DesignResult;
        if (!parsed?.concept) continue;
        const sc = parsed.concept.critique.scores.overall;
        tried.push({ seed: s, overall: sc, variant: parsed.concept.variantName.fa });
        await recordMemory(p, s, parsed);
        if (!best || sc > best.concept.critique.scores.overall) { best = parsed; bestSeed = s; }
      }
      if (best) {
        setResult(best); setSeed(bestSeed); setFloorIdx(0);
        setIteration({ best: bestSeed, tried });
        toast.success('بهترین طرح: seed ' + bestSeed + ' با امتیاز ' + best.concept.critique.scores.overall + ' از ' + rounds + ' کانسپت');
      } else setDesignError('هیچ کانسپتی تولید نشد');
    } catch (err) {
      setDesignError(err instanceof Error ? err.message : String(err));
    } finally { setIterating(false); }
  }, [recordMemory, toast]);

  // Honest bridge state: browser preview has no Electron IPC.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!window.electronAPI || window.electronAPI.bridgeAvailable === false) {
        if (alive) setBridge({ state: 'down', error: 'browser preview — desktop app required for execution' });
        return;
      }
      try {
        const res = await window.electronAPI.testIntegration('revit', 8083);
        if (alive) setBridge(res.connected ? { state: 'up' } : { state: 'down', error: res.error || 'no listener on 8083 — launch Revit 2026 with the MCP plugin' });
      } catch (err) {
        if (alive) setBridge({ state: 'down', error: err instanceof Error ? err.message : String(err) });
      }
    })();
    return () => { alive = false; };
  }, []);

  const design = useCallback(async (p: string, s: number) => {
    setDesigning(true); setDesignError(null); setRecords([]); setRunError(null);
    try {
      const res = await window.electronAPI.callMCP('revit-design-mcp', 'design_from_prompt', { prompt: p, seed: s });
      const text = res.text || '';
      let parsed: DesignResult;
      try { parsed = JSON.parse(text); } catch { throw new Error('Design server returned non-JSON output: ' + text.slice(0, 140)); }
      if (res.ok === false && text.startsWith('ERROR')) throw new Error(text.slice(0, 300));
      setResult(parsed);
      setFloorIdx(0);
      void recordMemory(p, s, parsed);
      toast.success('طرح ساخته شد — ' + parsed.concept.variantName.fa + '، ' + parsed.concept.facade.fa);
    } catch (err) {
      setDesignError(err instanceof Error ? err.message : String(err));
      setResult(null);
    } finally { setDesigning(false); }
  }, [toast]);

  const execute = useCallback(async () => {
    if (!result?.executableSteps?.length) return;
    setRunning(true); setRunError(null);
    setRecords(result.executableSteps.map(s => ({ id: s.id, label: s.label, tool: s.tool, status: 'pending' as StepStatus })));
    setLog(['-- DAEDALUS → Revit: executing ' + result.executableSteps.length + ' chunked steps --']);
    let failed = 0;
    for (let i = 0; i < result.executableSteps.length; i++) {
      const step = result.executableSteps[i];
      setRecords(prev => prev.map((r, k) => k === i ? { ...r, status: 'running' } : r));
      setLog(l => [...l, `▸ ${step.label}`]);
      try {
        const res = await window.electronAPI.callMCP('revit-mcp', step.tool, step.args);
        const ok = res.ok && !/^ERROR/i.test(res.text || '');
        setRecords(prev => prev.map((r, k) => k === i ? { ...r, status: ok ? 'done' : 'error', snippet: (res.text || '').slice(0, 160) } : r));
        setLog(l => [...l, (ok ? '  ✓ ' : '  ✕ ') + step.tool + ' — ' + (res.text || '').slice(0, 150)]);
        if (!ok) { failed++; setRunError('Revit rejected "' + step.label + '": ' + (res.text || '').slice(0, 220)); break; }
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        setRecords(prev => prev.map((r, k) => k === i ? { ...r, status: 'error', snippet: msg.slice(0, 160) } : r));
        setLog(l => [...l, '  ✕ ' + step.tool + ' — ' + msg.slice(0, 150)]);
        setRunError(msg);
        break;
      }
    }
    if (!failed) toast.success('طرح در Revit اجرا شد — ' + result.executableSteps.length + ' مرحله موفق');
    else toast.error('اجرا در اولین خطا متوقف شد — مرز صادقانه، هیچ چیز شبیه‌سازی نشده');
    setRunning(false);
  }, [result, toast]);

  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [log]);

  const svg = useMemo(() => {
    if (!result?.svgs?.length) return null;
    return result.svgs[Math.min(floorIdx, result.svgs.length - 1)];
  }, [result, floorIdx]);

  const net = useMemo(() => result ? result.concept.perFloor.reduce((s, f) => s + f.rooms.reduce((a, r) => a + r.area, 0), 0) : 0, [result]);

  return (
    <div className="space-y-4">
      {toasts.map((t) => (
        <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />
      ))}

      {/* Prompt input */}
      <Card className="relative overflow-hidden">
        <div className="aurora-layer !opacity-30" aria-hidden="true">
          <div className="aurora-band" /><div className="aurora-band b2" /><div className="aurora-veil" />
        </div>
        <div className="relative z-[1]">
          <CardHeader>
            <CardTitle className="text-base">پرامپت → طراحی → Revit</CardTitle>
            <p className="text-xs text-surface-900/75 mt-0.5">
              Describe the building in Persian or English — DAEDALUS parses it, generates a scored concept, and builds it in Revit 2026 through the MCP bridge.
            </p>
          </CardHeader>
          <CardContent>
            <textarea
              className="w-full min-h-[72px] rounded-lg border border-surface-200 bg-surface-50 p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-accent/40 transition-shadow"
              placeholder="مثال: یک هتل ۶ طبقه با ۴۰ اتاق و رستوران روی زمین ۱۰۰۰ متر — or: two-storey clinic 350 m2 with 5 examination rooms"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={designing || running}
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={() => design(prompt, seed)} disabled={designing || !prompt.trim() || running}>
                {designing ? <><span className="loading-spinner !w-3.5 !h-3.5" /> در حال طراحی…</> : '✦ تولید طرح'}
              </Button>
              <Button variant="secondary" onClick={() => { setSeed(s => s + 1); }} disabled={designing || running} title="Change the creativity seed for a different concept">
                🎲 Seed {seed}
              </Button>
              <Button variant="secondary" onClick={() => { setSeed(s => s + 1); design(prompt, seed + 1); }} disabled={designing || running}>
                طرح دیگر
              </Button>
              <Button variant="secondary" onClick={() => autoIterate(prompt, 5)} disabled={designing || iterating || running || !window.electronAPI || window.electronAPI.bridgeAvailable === false} title="۵ seed امتحان می‌کند و بهترین را نگه می‌دارد">
                {iterating ? <><span className="loading-spinner !w-3.5 !h-3.5" /> در حال ارزیابی…</> : '⚙ ارزیابی ۵ طرح'}
              </Button>
              <div className="flex-1" />
              <div className="flex items-center gap-1.5 text-xs" title={bridge.error || ''}>
                <span className={'inline-block w-2 h-2 rounded-full ' + (bridge.state === 'up' ? 'bg-success' : bridge.state === 'down' ? 'bg-error' : 'bg-surface-300')} />
                {bridge.state === 'up' ? 'Revit bridge live (8083)' : bridge.state === 'down' ? 'Revit bridge down' : 'checking…'}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map(ex => (
                <button key={ex.label} className="text-xs rounded-full border border-surface-200 px-2.5 py-1 text-surface-200 hover:border-accent hover:text-accent transition-colors" onClick={() => { setPrompt(ex.prompt); setSeed(ex.seed); }} disabled={designing || running}>
                  {ex.label}
                </button>
              ))}
            </div>
            {designError && (
              <div className="mt-3 rounded-lg border border-error/30 bg-error/5 p-3 text-xs text-error">
                {designError}
              </div>
            )}
          </CardContent>
        </div>
      </Card>

      {/* Iteration results */}
      {iteration && (
        <Card className="design-svg-in">
          <CardHeader><CardTitle className="text-base">ارزیابی خودکار — بهترین: seed {iteration.best}</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {iteration.tried.map(t => (
                <button key={t.seed} onClick={() => design(prompt, t.seed)}
                  className={'text-xs rounded-lg border px-3 py-1.5 transition-colors ' + (t.seed === iteration.best ? 'border-success text-success bg-success/5' : 'border-surface-200 text-surface-200 hover:border-accent hover:text-accent')}>
                  seed {t.seed} · {t.variant} · {t.overall}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Memory — best past designs */}
      {memory.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">حافظه طراح — بهترین کانسپت‌های گذشته</CardTitle>
              {bestForPrompt(prompt) && (
                <Button variant="secondary" onClick={() => design(bestForPrompt(prompt)!.prompt, bestForPrompt(prompt)!.seed)} disabled={designing || running}>
                  بازآفرینی بهترین این پرامپت ({bestForPrompt(prompt)!.overall})
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {memory.slice(0, 6).map((m, i) => (
                <button key={m.prompt + m.seed + i} onClick={() => { setPrompt(m.prompt); setSeed(m.seed); design(m.prompt, m.seed); }}
                  className="text-left rounded-lg border border-surface-200 p-2.5 hover:border-accent transition-colors exec-step-in" style={{ animationDelay: (i * 30) + 'ms' }}>
                  <div className="text-xs font-medium truncate">{m.prompt}</div>
                  <div className="text-[11px] text-surface-200 mt-0.5">seed {m.seed} · {m.variant} · {m.envelope.w}×{m.envelope.d}m · {m.floors} طبقه · {m.netM2}m² · امتیاز {m.overall}</div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Concept + preview */}
      {result && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card>
            <CardHeader><CardTitle className="text-base">کانسپت — {result.concept.variantName.fa} / {result.concept.facade.fa}</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-surface-200 p-2.5"><div className="text-surface-200">پلان</div><div className="font-medium mt-0.5">{result.concept.envelopeM.w} × {result.concept.envelopeM.d} m · {result.concept.floorsCount} طبقه</div></div>
                <div className="rounded-lg border border-surface-200 p-2.5"><div className="text-surface-200">تلفیق خالص</div><div className="font-medium mt-0.5">{Math.round(net)} m² (هدف {result.parsed.areaM2 ?? '—'})</div></div>
              </div>
              <div className="mt-3 space-y-1.5">
                <ScoreBar label="فشردگی" value={result.concept.critique.scores.compactness} />
                <ScoreBar label="نورگیری" value={result.concept.critique.scores.daylight} />
                <ScoreBar label="گردش" value={result.concept.critique.scores.circulation} />
                <ScoreBar label="تطبیق برنامه" value={result.concept.critique.scores.programFit} />
                <ScoreBar label="امتیاز کل" value={result.concept.critique.scores.overall} />
              </div>
              <ul className="mt-3 space-y-1 text-xs text-surface-200">
                {result.concept.critique.notes.map((n, i) => <li key={i}>• {n.fa}</li>)}
              </ul>
              <p className="mt-3 text-[11px] text-surface-200 border-t border-surface-200 pt-2">{result.concept.honesty.layout}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">پلان طبقه — {result.concept.perFloor[Math.min(floorIdx, result.concept.perFloor.length - 1)]?.levelFa}</CardTitle>
                {result.concept.perFloor.length > 1 && (
                  <div className="flex gap-1">
                    {result.concept.perFloor.map((_, i) => (
                      <button key={i} onClick={() => setFloorIdx(i)} className={'text-xs rounded-md px-2 py-1 border transition-colors ' + (i === floorIdx ? 'border-accent text-accent bg-accent/5' : 'border-surface-200 text-surface-200 hover:border-surface-300')}>{i === 0 ? 'همکف' : 'طبقه ' + (i + 1)}</button>
                    ))}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {svg ? (
                <div className="rounded-lg border border-surface-200 bg-surface-50 p-2 design-svg-in" dangerouslySetInnerHTML={{ __html: svg }} />
              ) : <p className="text-xs text-surface-200">No preview.</p>}
              <div className="mt-2 flex flex-wrap gap-1">
                {result.concept.perFloor[Math.min(floorIdx, result.concept.perFloor.length - 1)]?.rooms.map((r, i) => (
                  <span key={i} className="text-[11px] rounded-full bg-surface-100 px-2 py-0.5 text-surface-200">{r.nameFa} {r.area}m²</span>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Execution */}
      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">اجرا در Revit — {result.plan.meta.totalSteps} مرحله (batch ≤ ۵)</CardTitle>
              <Button onClick={execute} disabled={running || !bridgeReady || !result.executableSteps?.length}>
                {running ? <><span className="loading-spinner !w-3.5 !h-3.5" /> در حال ساخت…</> : '🏗 اجرا در Revit'}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {!bridgeReady && (
              <p className="text-xs text-surface-200 mb-3">اجرای واقعی نیازمند اپ دسکتاپ و Revit 2026 با پلاگین MCP فعال است. {bridge.error ? '(' + bridge.error + ')' : ''}</p>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ol className="space-y-1">
                {records.map((r, i) => (
                  <li key={r.id + i} className="flex items-start gap-2 text-xs py-1 exec-step-in" style={{ animationDelay: (i % 8) * 30 + 'ms' }}>
                    <span className="mt-0.5"><StepMark s={r.status} /></span>
                    <span className="flex-1">
                      <span className="font-medium">{r.label}</span>
                      <span className="text-surface-200 block truncate">{r.tool}{r.snippet ? ' — ' + r.snippet : ''}</span>
                    </span>
                  </li>
                ))}
                {!records.length && <li className="text-xs text-surface-200">هنوز اجرایی انجام نشده — «تولید طرح» را بزنید تا پلن فرمان ساخته شود.</li>}
              </ol>
              <div>
                <pre ref={logRef} className="max-h-64 overflow-auto rounded-lg bg-surface-900/60 border border-surface-200 p-3 text-[11px] leading-relaxed text-surface-200">{log.join('\n')}</pre>
                {runError && <p className="mt-2 text-xs text-error">{runError}</p>}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
