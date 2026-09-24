import React, { useState } from 'react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useProjectStore } from '../../stores/projectStore';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import { Button } from '../shared/Button';
import { Input } from '../shared/Input';
import { useToast, Toast } from '../shared/Toast';
import { briefAnalysisToMarkdown } from '../../services/briefEngine';
import { saveDeliverable, revealFile } from '../../services/exportService';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h3 className="text-sm font-semibold text-surface-900 uppercase tracking-wide mb-3">{title}</h3>
      {children}
    </div>
  );
}

function Chip({ label, tone }: { label: string; tone: 'pass' | 'warn' | 'fail' | 'neutral' }) {
  const cls =
    tone === 'pass'
      ? 'bg-success/10 text-success'
      : tone === 'warn'
        ? 'bg-warning/15 text-warning'
        : tone === 'fail'
          ? 'bg-error/10 text-error'
          : 'bg-surface-100 text-surface-600';
  return <span className={'inline-block px-2 py-0.5 rounded text-xs font-medium ' + cls}>{label}</span>;
}

const CATEGORY_TONE: Record<string, 'pass' | 'warn' | 'fail' | 'neutral'> = {
  site: 'pass',
  spatial: 'neutral',
  regulatory: 'warn',
  technical: 'neutral',
  style: 'neutral',
};

const EXAMPLE_BRIEF = 'A two-storey private villa for a family of five on a 400 m2 urban lot. Open-plan living, home office, courtyard, 3 bedrooms. Contemporary style with brick and concrete. Sustainable, good daylight.';
export function BriefAssistant() {
  const { currentRun, isAnalyzing, isNarrating, error, analyzeBrief, addNarrative, clearError } = useAssistantStore();
  const { projects, currentProject } = useProjectStore();
  const { toast, toasts, removeToast } = useToast();

  const [brief, setBrief] = useState('');
  const [siteInfo, setSiteInfo] = useState('');
  const [constraints, setConstraints] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState(currentProject?.id || '');

  const run = currentRun?.status === 'completed' && currentRun.analysis ? currentRun : null;
  const a = run?.analysis;

  const handleAnalyze = async (text?: string) => {
    const source = (text ?? brief).trim();
    if (!source) return;
    clearError();
    try {
      const project = projects.find((pr) => pr.id === selectedProjectId);
      await analyzeBrief(source, {
        projectName: project?.name,
        projectType: project?.type,
        siteInfo: siteInfo.trim() || undefined,
        constraints: constraints.trim() ? constraints.split(',').map((c) => c.trim()).filter(Boolean) : undefined,
      });
      toast.success('Analysis complete (deterministic engine)');
    } catch {
      toast.error('Analysis failed');
    }
  };

  const handleNarrative = async () => {
    await addNarrative();
    if (currentRun?.narrative) toast.success('AI narrative added');
  };

  const handleExport = async (kind: 'markdown' | 'json') => {
    if (!a || !run) return;
    const content = kind === 'markdown'
      ? briefAnalysisToMarkdown(a)
      : JSON.stringify({ brief: run.brief, analysis: a }, null, 2);
    const res = await saveDeliverable({
      defaultFilename: 'daedalus-brief-analysis.' + (kind === 'markdown' ? 'md' : 'json'),
      content,
      kind,
    });
    if (res.saved && res.path) {
      toast.success('Saved: ' + res.path);
      await revealFile(res.path);
    } else if (res.error) {
      toast.error(res.error);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>AI Architectural Assistant</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-1">Project Brief</label>
              <textarea
                className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 placeholder-surface-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all min-h-[110px]"
                placeholder={'Describe the project, e.g. ' + EXAMPLE_BRIEF}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Site information (optional)"
                placeholder="e.g. 20x20 m urban lot, north-facing street"
                value={siteInfo}
                onChange={(e) => setSiteInfo(e.target.value)}
              />
              <Input
                label="Constraints (optional, comma-separated)"
                placeholder="e.g. max height 8.5 m, 60% footprint limit"
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
              />
            </div>

            {projects.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-surface-700 mb-1">Link to project (optional)</label>
                <select
                  className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                >
                  <option value="">No project</option>
                  {projects.map((pr) => (
                    <option key={pr.id} value={pr.id}>{pr.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-3 flex-wrap">
              <Button onClick={() => handleAnalyze()} loading={isAnalyzing} disabled={!brief.trim()}>
                {isAnalyzing ? 'Analyzing...' : 'Analyze Brief'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setBrief(EXAMPLE_BRIEF); }}>
                Try example
              </Button>
              {brief.trim() === '' && (
                <span className="text-xs text-surface-400">Enter a brief to enable analysis</span>
              )}
            </div>

            <p className="text-xs text-surface-400">
              Runs on the built-in deterministic engine - no AI provider required. Optional AI narrative on top when a provider is configured.
            </p>

            {error && (
              <div className="p-3 bg-error/5 border border-error/20 rounded-lg text-sm text-error" role="alert">
                {error}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      {isAnalyzing && (
        <Card>
          <CardContent>
            <div className="flex items-center gap-3 py-6 justify-center">
              <div className="loading-spinner" />
              <span className="text-sm text-surface-500">Computing structured brief analysis...</span>
            </div>
          </CardContent>
        </Card>
      )}

      {currentRun?.status === 'failed' && currentRun.error && !isAnalyzing && (
        <Card>
          <CardContent>
            <div className="p-3 bg-error/5 border border-error/20 rounded-lg text-sm text-error" role="alert">
              {currentRun.error}
            </div>
          </CardContent>
        </Card>
      )}

      {run && a && !isAnalyzing && (
        <Card>
          <CardHeader
            actions={
              <div className="flex gap-2 flex-wrap">
                <Button variant="secondary" size="sm" onClick={handleNarrative} loading={isNarrating} disabled={!!run.narrative}>
                  {run.narrative ? 'AI Narrative Added' : isNarrating ? 'Writing...' : 'Generate AI Narrative'}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handleExport('markdown')}>Export Markdown</Button>
                <Button variant="secondary" size="sm" onClick={() => handleExport('json')}>Export JSON</Button>
              </div>
            }
          >
            <CardTitle>Analysis Result</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-surface-500">
              <Chip label={a.parsed.buildingType} tone="neutral" />
              <Chip label={'Area: ' + (a.parsed.targetAreaM2 ?? 'n/s') + ' m2'} tone="neutral" />
              <Chip label={'Storeys: ' + a.parsed.floors} tone="neutral" />
              {a.parsed.siteAreaM2 ? <Chip label={'Site: ' + a.parsed.siteAreaM2 + ' m2'} tone="pass" /> : null}
              {a.program.diffM2 > 0 ? <Chip label={'Program shortfall: ' + Math.round(a.program.diffM2) + ' m2'} tone="warn" /> : null}
              {a.program.diffM2 < 0 ? <Chip label={'Program surplus: ' + Math.round(-a.program.diffM2) + ' m2'} tone="warn" /> : null}
            </div>

            {run.narrative && (
              <div className="mb-6 p-4 bg-primary-50 border border-primary-200 rounded-lg">
                <div className="mb-1 text-xs text-surface-400 flex gap-4">
                  <span>Model: {run.narrative.model}</span>
                  <span>Tokens: {run.narrative.tokensUsed}</span>
                  <span>Latency: {run.narrative.latency}ms</span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm text-surface-800 leading-relaxed">{run.narrative.content}</pre>
              </div>
            )}
            {currentRun?.narrativeError && (
              <div className="mb-6 p-3 bg-warning/5 border border-warning/30 rounded-lg text-sm text-warning" role="alert">
                {currentRun.narrativeError}
              </div>
            )}

            <Section title="Design Requirements">
              <ul className="space-y-1.5">
                {a.requirements.map((r) => (
                  <li key={r.id} className="flex items-start gap-2 text-sm text-surface-700">
                    <span className="mt-0.5"><Chip label={r.category} tone={CATEGORY_TONE[r.category] ?? 'neutral'} /></span>
                    <span>{r.text}{r.source === 'derived' ? <em className="text-surface-400 text-xs"> (derived)</em> : null}</span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Spatial Program">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-surface-400 border-b border-surface-200">
                      <th className="py-2 pr-3 font-medium">Space</th>
                      <th className="py-2 pr-3 font-medium">Count</th>
                      <th className="py-2 pr-3 font-medium">Area each</th>
                      <th className="py-2 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.program.rooms.map((r, i) => (
                      <tr key={i} className="border-b border-surface-100 last:border-0">
                        <td className="py-1.5 pr-3 text-surface-800">{r.name}</td>
                        <td className="py-1.5 pr-3 text-surface-600">{r.count}</td>
                        <td className="py-1.5 pr-3 text-surface-600">{Math.round(r.areaM2)} m2</td>
                        <td className="py-1.5 font-medium text-surface-800">{Math.round(r.areaM2 * r.count)} m2</td>
                      </tr>
                    ))}
                    <tr>
                      <td className="pt-2 pr-3 font-semibold text-surface-900">Net total</td>
                      <td />
                      <td />
                      <td className="pt-2 font-semibold text-surface-900">{Math.round(a.program.totalM2)} m2</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {a.program.targetM2 ? (
                <p className="text-xs text-surface-400 mt-2">
                  Target {a.program.targetM2} m2 gross - net program is {Math.round(a.program.totalM2)} m2 (rest is circulation/construction)
                </p>
              ) : null}
            </Section>

            <Section title="Massing Alternatives">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {a.alternatives.map((alt) => (
                  <div key={alt.name} className="border border-surface-200 rounded-xl p-4 bg-surface-50/60">
                    <p className="font-semibold text-surface-900 text-sm">{alt.name}</p>
                    <p className="text-xs text-surface-500 mt-0.5 mb-3">{alt.strategy}</p>
                    <div className="grid grid-cols-3 gap-2 mb-3 text-center">
                      <div className="bg-surface-50 rounded-lg border border-surface-200 py-1.5">
                        <p className="text-sm font-semibold text-surface-900">{alt.floors}</p>
                        <p className="text-[10px] text-surface-400 uppercase">Storeys</p>
                      </div>
                      <div className="bg-surface-50 rounded-lg border border-surface-200 py-1.5">
                        <p className="text-sm font-semibold text-surface-900">{Math.round(alt.footprintM2)}</p>
                        <p className="text-[10px] text-surface-400 uppercase">m2 foot</p>
                      </div>
                      <div className="bg-surface-50 rounded-lg border border-surface-200 py-1.5">
                        <p className="text-sm font-semibold text-surface-900">{alt.heightM}</p>
                        <p className="text-[10px] text-surface-400 uppercase">m high</p>
                      </div>
                    </div>
                    <p className="text-xs text-success mb-1"><span className="font-medium">Pros</span> - {alt.pros.join('; ')}</p>
                    <p className="text-xs text-surface-500"><span className="font-medium">Cons</span> - {alt.cons.join('; ')}</p>
                  </div>
                ))}
              </div>
            </Section>
            <Section title="Validation Checks">
              <ul className="space-y-1.5">
                {a.checks.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-surface-700">
                    <Chip label={c.status} tone={c.status === 'pass' ? 'pass' : c.status === 'warn' ? 'warn' : 'fail'} />
                    <span><span className="font-medium">{c.check}:</span> {c.value} - {c.detail}</span>
                  </li>
                ))}
              </ul>
            </Section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Section title="Structural Estimate">
                <ul className="space-y-1 text-sm text-surface-700">
                  {a.structure.map((s, i) => (
                    <li key={i} className="flex justify-between gap-3 border-b border-surface-100 py-1">
                      <span>{s.element}</span>
                      <span className="font-medium text-surface-900">{s.value}</span>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section title="Order-of-Magnitude Cost">
                <ul className="space-y-1 text-sm text-surface-700">
                  {a.cost.map((c, i) => (
                    <li key={i} className="flex justify-between gap-3 border-b border-surface-100 py-1">
                      <span>{c.item}</span>
                      <span className="font-medium text-surface-900">{money(c.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-surface-400 mt-2">Class-5 conceptual estimate - budget planning only, not for procurement.</p>
              </Section>
            </div>

            <Section title="Design Checklist">
              <ul className="space-y-1.5">
                {a.checklist.map((c, i) => (
                  <li key={i} className="text-sm text-surface-700 flex items-start gap-2">
                    <span className="text-surface-300 mt-0.5 select-none">[ ]</span>
                    <span><span className="font-medium">{c.phase}:</span> {c.item} - <span className="text-surface-400">{c.why}</span></span>
                  </li>
                ))}
              </ul>
            </Section>

            {a.openQuestions.length > 0 && (
              <Section title="Open Questions for the Client">
                <ul className="space-y-1.5">
                  {a.openQuestions.map((q, i) => (
                    <li key={i} className="text-sm text-surface-700 flex items-start gap-2">
                      <span className="text-primary-400 mt-0.5">?</span>
                      <span>{q}</span>
                    </li>
                  ))}
                </ul>
              </Section>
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
