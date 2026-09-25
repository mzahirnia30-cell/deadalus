import React, { useEffect, useRef, useState } from 'react';
import type { ChatConversation, RunState, StepItem } from '../../stores/chatStore';
import { dbOp, type RunRow, type DecisionRow, type LessonRow, type SelfEvalRow } from '../../services/cognition/dbClient';

export interface SourceItem { url: string; title: string; at: string }
export interface ArtifactItem { kind: 'design' | 'report'; label: string; path?: string; at: string }

type Tab = 'workspace' | 'run' | 'sources' | 'artifacts' | 'data';

// ContextInspector — the right pane of the pro workspace: what the agent has
// (granted folders/attached files), what it is doing right now (live run with
// timings + raw data), what it read from the web (sources), and what it
// produced (designs/reports). Everything visible; nothing hidden.
//
// v1.12 layout contract (the reported bug: the last tab was cut off and the
// wheel never moved the pane):
//   1. the pane is `h-full min-h-0 overflow-hidden` and is a flex COLUMN, so the
//      header and tab strip are fixed and the body owns the remaining height;
//   2. the tab strip is a 2-row grid of equal cells — five `flex-1` labels inside
//      300 px is what clipped "Data", and a proportional strip can always clip
//      the last one again;
//   3. exactly ONE scroll container (`flex-1 min-h-0 overflow-y-auto
//      overscroll-contain`) with bottom padding, so the final row is reachable
//      and a wheel event over the pane can never leak to the chat behind it.
export function ContextInspector({
  open, onClose, run, conversation, folders, attachedFiles, sources, artifacts, onRevokeFolder, onRevokeFile, rawThinking, onToggleRaw,
}: {
  open: boolean;
  onClose: () => void;
  run?: RunState;
  conversation?: ChatConversation;
  folders: string[];
  attachedFiles: string[];
  sources: SourceItem[];
  artifacts: ArtifactItem[];
  onRevokeFolder: (f: string) => void;
  onRevokeFile: (f: string) => void;
  rawThinking: boolean;
  onToggleRaw: (v: boolean) => void;
}) {
  const [tab, setTab] = useState<Tab>('workspace');
  const runRef = useRef<HTMLDivElement>(null);
  const [dbRuns, setDbRuns] = useState<RunRow[]>([]);
  const [dbDecisions, setDbDecisions] = useState<DecisionRow[]>([]);
  const [dbLessons, setDbLessons] = useState<LessonRow[]>([]);
  const [dbEvals, setDbEvals] = useState<SelfEvalRow[]>([]);

  useEffect(() => {
    if (tab !== 'data') return;
    void (async () => {
      const [runs, decisions, lessons, evals] = await Promise.all([
        dbOp<RunRow[]>('run/list', { limit: 12 }).catch(() => []),
        dbOp<DecisionRow[]>('decision/list', { limit: 10 }).catch(() => []),
        dbOp<LessonRow[]>('lesson/list', { limit: 10 }).catch(() => []),
        dbOp<SelfEvalRow[]>('self_eval/list', { limit: 5 }).catch(() => []),
      ]);
      setDbRuns(runs); setDbDecisions(decisions); setDbLessons(lessons); setDbEvals(evals);
    })();
  }, [tab]);

  useEffect(() => {
    if (tab === 'run') runRef.current?.scrollTo({ top: runRef.current.scrollHeight });
  }, [tab, run?.steps.length, run?.liveText]);

  if (!open) return null;
  const tabs: Array<{ id: Tab; label: string; badge?: number }> = [
    { id: 'workspace', label: 'Workspace', badge: folders.length + attachedFiles.length || undefined },
    { id: 'run', label: 'Run', badge: run ? run.steps.length || undefined : undefined },
    { id: 'sources', label: 'Sources', badge: sources.length || undefined },
    { id: 'artifacts', label: 'Artifacts', badge: artifacts.length || undefined },
    { id: 'data', label: 'Data' },
  ];

  return (
    <aside className="w-[300px] shrink-0 h-full min-h-0 overflow-hidden flex flex-col border-l border-surface-200 bg-surface-50/80 inspector-in">
      <header className="px-3 pt-3 pb-1 flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold text-surface-700">Context Inspector</span>
        <button onClick={onClose} className="text-surface-400 hover:text-surface-700" aria-label="Close the inspector">✕</button>
      </header>
      {/* Two rows of equal cells: every tab keeps its full label at any width. */}
      <div className="grid grid-cols-3 gap-1 px-2 pb-1 shrink-0">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
            title={t.label}
            className={'min-w-0 truncate rounded-lg px-1.5 py-1.5 text-[0.79em] font-medium transition-colors ' +
              (tab === t.id ? 'bg-primary-50 text-primary-700' : 'text-surface-500 hover:bg-surface-100')}>
            {t.label}{t.badge ? <span className="ml-1 text-[0.64em] bg-primary-100 text-primary-700 rounded-full px-1.5">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-8 space-y-2 scrollbar-thin">
        {tab === 'workspace' && (
          <>
            <SectionTitle>Granted folders</SectionTitle>
            {!folders.length && <Empty>پوشه‌ای اضافه نشده — با 📁 در کامپوزر یک پوشه پروژه بده تا ایجنت بتواند کار کند.</Empty>}
            {folders.map((f) => (
              <Chip key={f} label={'📁 ' + f} onRemove={() => onRevokeFolder(f)} />
            ))}
            <SectionTitle>Attached files</SectionTitle>
            {!attachedFiles.length && <Empty>No files attached in this session.</Empty>}
            {attachedFiles.map((f) => (
              <Chip key={f} label={'📄 ' + f.split(/[\\/]/).pop()} onRemove={() => onRevokeFile(f)} />
            ))}
            <SectionTitle>Thinking data</SectionTitle>
            <label className="flex items-center justify-between rounded-xl border border-surface-200 bg-surface-100/50 px-3 py-2 cursor-pointer">
              <span className="text-[0.79em] text-surface-700">Raw untruncated tool data</span>
              <input type="checkbox" checked={rawThinking} onChange={(e) => onToggleRaw(e.target.checked)} className="accent-[var(--primary-500)]" />
            </label>
            <p className="text-[0.71em] text-surface-400 px-1">When ON, tool results in the Run tab keep the full payload (bounded at 60 KB) instead of a 1.2 KB excerpt.</p>
          </>
        )}

        {tab === 'run' && (
          <div ref={runRef} className="space-y-1.5">
            {!run && !conversation?.messages.some((m) => m.steps?.length) && <Empty>No runs yet in this conversation.</Empty>}
            {run && (
              <>
                {run.steps.map((s, i) => <StepRow key={i} step={s} raw={rawThinking} />)}
                {run.liveText && <StepRow step={{ kind: 'status', text: 'streaming answer…', at: new Date().toISOString() }} raw={rawThinking} />}
              </>
            )}
            {conversation?.messages.filter((m) => m.steps?.length).flatMap((m, mi) =>
              (m.steps || []).map((s, si) => <StepRow key={mi + '-' + si} step={s} raw={rawThinking} />),
            )}
          </div>
        )}

        {tab === 'sources' && (
          <>
            {!sources.length && <Empty>Sources fetched from the web appear here (web_search / web_fetch / archdaily_import).</Empty>}
            {sources.map((s, i) => (
              <a key={i} href={s.url} target="_blank" rel="noreferrer"
                className="block rounded-xl border border-surface-200 bg-surface-100/60 px-3 py-2 hover:border-primary-300 transition-colors source-card">
                <div className="text-[0.79em] font-medium text-surface-800 truncate">{s.title || s.url}</div>
                <div className="text-[0.71em] text-primary-600 truncate">{s.url}</div>
              </a>
            ))}
          </>
        )}

        {tab === 'data' && (
          <>
            <SectionTitle>Agent runs (SQLite)</SectionTitle>
            {!dbRuns.length && <Empty>هنوز رکوردی نیست — هر گفتگو در دیتابیس دائمی ایجنت ثبت می‌شود.</Empty>}
            {dbRuns.map((r) => (
              <div key={r.id} className="rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className={'text-[0.71em] font-semibold ' + (r.status === 'done' ? 'text-success' : r.status === 'error' ? 'text-error' : 'text-primary-600')}>{r.status}</span>
                  <span className="text-[0.64em] text-surface-400 font-mono">{r.steps} steps · {r.tokens_in + r.tokens_out} tok</span>
                </div>
                <div className="text-[0.71em] text-surface-600 truncate mt-0.5" title={r.task}>{r.task || '(no task text)'}</div>
              </div>
            ))}
            <SectionTitle>Decisions (traceability)</SectionTitle>
            {!dbDecisions.length && <Empty>تصمیم‌های مسیریابی/مجوز اینجا با دلیل ثبت می‌شوند.</Empty>}
            {dbDecisions.map((d) => (
              <div key={d.id} className="rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-1.5">
                <div className="text-[0.71em] text-surface-700 truncate">{d.question}</div>
                <div className="text-[0.64em] text-surface-400 truncate">→ {d.chosen}{d.reason ? ` · ${d.reason}` : ''}</div>
              </div>
            ))}
            <SectionTitle>Lessons (procedural memory)</SectionTitle>
            {!dbLessons.length && <Empty>قوانین آموخته‌شده از بازخورد شما اینجا جمع می‌شود.</Empty>}
            {dbLessons.map((l) => (
              <div key={l.id} className="rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-1.5">
                <div className="text-[0.71em] text-surface-700">{l.rule}</div>
                <div className="text-[0.64em] text-surface-400">weight {l.weight.toFixed(1)} · {l.hits}×</div>
              </div>
            ))}
            <SectionTitle>Self-evals (actual vs ideal/ought)</SectionTitle>
            {!dbEvals.length && <Empty>خود-ارزیابی‌ها پس از هر run ثبت می‌شوند (Self-Discrepancy).</Empty>}
            {dbEvals.map((e) => (
              <div key={e.id} className="rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-1.5">
                <div className="text-[0.64em] text-surface-400 font-mono">ideal-gap {(e.ideal_gap * 100).toFixed(0)}% · ought-gap {(e.ought_gap * 100).toFixed(0)}%</div>
                <div className="text-[0.71em] text-surface-600">{e.top_shortfall !== '—' ? e.top_shortfall : 'stable'}</div>
              </div>
            ))}
          </>
        )}

        {tab === 'artifacts' && (
          <>
            {!artifacts.length && <Empty>Designs and exported reports land here.</Empty>}
            {artifacts.map((a, i) => (
              <div key={i} className="rounded-xl border border-surface-200 bg-surface-100/60 px-3 py-2">
                <div className="text-[0.79em] font-medium text-surface-800">{a.kind === 'design' ? '📐 ' : '📄 '}{a.label}</div>
                {a.path && <div className="text-[0.71em] text-surface-400 truncate mt-0.5">{a.path}</div>}
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="text-[0.71em] uppercase tracking-wide text-surface-400 font-semibold pt-1">{children}</div>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-[0.79em] text-surface-400 px-1 py-2 leading-relaxed">{children}</div>;
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <div className="group flex items-center justify-between gap-2 rounded-lg border border-surface-200 bg-surface-100 px-2.5 py-1.5 chip-in">
      <span className="text-[0.79em] text-surface-700 truncate font-mono" title={label}>{label}</span>
      <button onClick={onRemove} title="Revoke" className="hidden group-hover:block text-error text-xs">🗑</button>
    </div>
  );
}

function StepRow({ step, raw }: { step: StepItem; raw: boolean }) {
  const [openDetail, setOpenDetail] = useState(false);
  if (step.kind === 'phase') {
    return <div className="text-[0.79em] font-semibold text-primary-600 pt-1">▸ {step.label}</div>;
  }
  if (step.kind === 'status') {
    return <div className="text-[0.79em] text-surface-500">· {step.text}</div>;
  }
  return (
    <div className="rounded-lg border border-surface-200 bg-surface-50 px-2.5 py-1.5 step-in">
      <div className="flex items-start gap-1.5">
        <span className={step.ok === true ? 'text-success' : step.ok === false ? 'text-error' : 'text-primary-500'}>
          {step.ok === true ? '✓' : step.ok === false ? '✕' : '◌'}
        </span>
        <div className="min-w-0 flex-1">
          <span className="font-mono text-[0.71em] text-surface-600">{step.name}</span>
          {step.summary && <span className="text-[0.79em] text-surface-600"> — {step.summary}</span>}
          {step.detail && (
            <>
              <button className="ml-2 text-[0.71em] text-primary-600 underline" onClick={() => setOpenDetail((v) => !v)}>
                {openDetail ? 'hide' : 'raw'}
              </button>
              {openDetail && (
                <pre className={'mt-1 p-2 rounded bg-surface-100 border border-surface-200 text-[0.71em] overflow-auto whitespace-pre-wrap ' + (raw ? 'max-h-96' : 'max-h-44')}>
                  {step.detail}
                </pre>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
