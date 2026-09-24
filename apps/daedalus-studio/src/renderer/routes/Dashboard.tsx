import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjectStore } from '../stores/projectStore';
import { useSettingsStore } from '../stores/settingsStore';
import { nextSeed } from '../services/agentRouter';
import { dbOp, type DecisionRow, type LessonRow, type TokenSummary } from '../services/cognition/dbClient';

// Dashboard — one screen, no page scroll (the shell owns the viewport).
//
// Every number here comes from something real: the plan is drawn from the
// deterministic engine (revit-design-mcp), the tiles read agent.db, and the
// trace reads the decisions the agent actually recorded. Anything unreadable
// renders as "—" rather than a plausible zero. The hero is a still frame — one
// engine run drawn at once, redrawn only when the user presses Regenerate.

interface HeroRoom { name: string; nameFa?: string; area: number; x: number; y: number; w: number; h: number }
interface HeroFloor { level: string; rooms: HeroRoom[] }
interface HeroConcept {
  variantName: { fa: string; en: string };
  facade: { fa: string; en: string };
  envelopeM: { w: number; d: number };
  floorsCount: number;
  perFloor: HeroFloor[];
  critique: { scores: { overall: number } };
  architectDna?: { name: string; wallType: string } | null;
}

const HERO_BRIEF = 'ویلا دوطبقه ۲۵۰ متر با ۳ اتاق خواب، نشیمن، آشپزخانه';

// The ledger tiles re-read agent.db on this cadence. It is deliberately a
// separate constant from the hero: the *plan* is a still frame that only
// Regenerate redraws, while the numbers beside it may refresh.
const LEDGER_REFRESH_MS = 30_000;

const dash = '—';
const num = (v: number | null | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? String(v) : dash);
const compact = (v: number | null | undefined): string =>
  typeof v !== 'number' || !Number.isFinite(v) ? dash : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v);

function ConceptSnapshot() {
  const [concept, setConcept] = React.useState<HeroConcept | null>(null);
  const [phase, setPhase] = React.useState<'loading' | 'done' | 'offline'>('loading');
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    const run = async () => {
      setPhase('loading');
      setConcept(null);
      try {
        const res = await window.electronAPI.callMCP('revit-design-mcp', 'preview_design', {
          prompt: HERO_BRIEF,
          seed: nextSeed(),
        });
        if (!alive) return;
        const parsed = JSON.parse(res.text) as { concept: HeroConcept };
        if (!parsed?.concept?.perFloor?.length) throw new Error('no concept');
        setConcept(parsed.concept);
        setPhase('done');
      } catch {
        if (alive) setPhase('offline');
      }
    };
    void run();
    return () => { alive = false; };
  }, [tick]);

  const rooms = concept ? concept.perFloor.reduce((s, f) => s + f.rooms.length, 0) : 0;
  const net = concept
    ? concept.perFloor.reduce((s, f) => s + f.rooms.reduce((a, r) => a + (Number(r.area) || 0), 0), 0)
    : 0;

  return (
    <section className="card hero" aria-label="Design engine snapshot">
      <svg viewBox="0 0 560 240" className="text-surface-900" preserveAspectRatio="xMidYMid meet" style={{ width: 300, height: 96 }}>
        {concept ? (
          concept.perFloor.map((floor, fi) => {
            const pad = 16;
            const scale = Math.min(520 / (concept.envelopeM.w + 4), 200 / (concept.envelopeM.d + 4));
            const ox = 20 + fi * (concept.envelopeM.w * scale + 40);
            const maxA = Math.max(...floor.rooms.map((x) => x.area), 1) || 1;
            return (
              <g key={fi}>
                <text x={ox} y={14} fontSize="11" fill="currentColor" fillOpacity={0.55}>
                  {floor.level}
                </text>
                <rect x={ox} y={pad} width={concept.envelopeM.w * scale} height={concept.envelopeM.d * scale}
                  fill="none" stroke="currentColor" strokeOpacity={0.85} strokeWidth="2" />
                {floor.rooms.map((r, ri) => {
                  // Room fills follow the surface ink, so a monochrome or
                  // textured pack stays monochrome — never a fixed blue.
                  const t = 0.35 + 0.65 * (r.area / maxA);
                  return (
                    <g key={ri}>
                      <rect x={ox + r.x * scale} y={pad + r.y * scale} width={r.w * scale} height={r.h * scale}
                        fill="currentColor" fillOpacity={0.05 + 0.14 * (1 - t)}
                        stroke="currentColor" strokeOpacity={0.55} strokeWidth="0.8" />
                      {r.w * scale > 34 && r.h * scale > 14 && (
                        <text x={ox + (r.x + r.w / 2) * scale} y={pad + (r.y + r.h / 2) * scale + 3}
                          fontSize="8.5" textAnchor="middle" fill="currentColor" fillOpacity={0.75}>
                          {r.nameFa || r.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })
        ) : (
          <text x="280" y="120" textAnchor="middle" fontSize="12" fill="currentColor" fillOpacity={0.45}>
            {phase === 'offline' ? 'Engine offline — honest empty state, no fake plan' : 'Running the deterministic engine…'}
          </text>
        )}
      </svg>

      <div className="grow min-w-0">
        <div className="hero-title">{concept ? concept.variantName.fa + ' / ' + concept.facade.fa : 'Concept snapshot'}</div>
        <div style={{ color: 'var(--surface-500)', fontSize: 11.5, marginTop: 2 }}>
          {concept
            ? `موتور قطعی · ${concept.architectDna ? concept.architectDna.name + ' · ' : ''}${rooms} فضا در ${concept.floorsCount} طبقه · امتیاز ${concept.critique.scores.overall}/100`
            : phase === 'offline'
              ? 'موتور طراحی در دسترس نیست — چیزی ساخته نشد، پس چیزی هم ادعا نمی‌کنیم.'
              : 'در حال خواندن بریف و جانمایی فضاها…'}
        </div>
        {concept && (
          <div className="chips">
            <span className="chip os-num">{concept.envelopeM.w}×{concept.envelopeM.d} m</span>
            <span className="chip os-num">{num(concept.floorsCount)} floors</span>
            <span className="chip os-num">{compact(net)} m² net</span>
            <span className="chip os-num">score {num(concept.critique.scores.overall)}</span>
          </div>
        )}
      </div>

      <button type="button" className="os-btn ghost" onClick={() => setTick((n) => n + 1)}>
        Regenerate ↻
      </button>
    </section>
  );
}

function LedgerTiles() {
  const [summary, setSummary] = React.useState<TokenSummary | null>(null);
  const [decisions, setDecisions] = React.useState<DecisionRow[] | null>(null);
  const [lessons, setLessons] = React.useState<LessonRow[] | null>(null);

  React.useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const s = await dbOp<TokenSummary>('token/summary');
        if (alive) setSummary(s);
      } catch { if (alive) setSummary(null); }
      try {
        const d = await dbOp<DecisionRow[]>('decision/list', { limit: 200 });
        if (alive) setDecisions(d);
      } catch { if (alive) setDecisions(null); }
      try {
        const l = await dbOp<LessonRow[]>('lesson/list', { limit: 200 });
        if (alive) setLessons(l);
      } catch { if (alive) setLessons(null); }
    };
    void pull();
    const iv = window.setInterval(() => void pull(), LEDGER_REFRESH_MS);
    return () => { alive = false; window.clearInterval(iv); };
  }, []);

  const last24 = summary?.last24h;
  const allTime = summary?.allTime;

  return (
    <div className="tiles">
      <div className="tile">
        <div className="k">Context tokens · 24h</div>
        <div className="v os-num">{last24 ? compact(last24.tin + last24.tout) : dash}</div>
        <div className="n">{allTime ? `Σ ${compact(allTime.tin + allTime.tout)} tok all-time` : 'ledger unreadable'}</div>
      </div>
      <div className="tile">
        <div className="k">Runs · 24h</div>
        <div className="v os-num">{last24 ? num(last24.runs) : dash}</div>
        <div className="n">in {last24 ? compact(last24.tin) : dash} · out {last24 ? compact(last24.tout) : dash}</div>
      </div>
      <div className="tile">
        <div className="k">Decisions recorded</div>
        <div className="v os-num">{decisions ? num(decisions.length) : dash}</div>
        <div className="n">traceable in the Run view</div>
      </div>
      <div className="tile">
        <div className="k">Lessons learned</div>
        <div className="v os-num">{lessons ? num(lessons.length) : dash}</div>
        <div className="n">rules the agent applies next run</div>
      </div>
    </div>
  );
}

function DecisionTrace() {
  const [rows, setRows] = React.useState<DecisionRow[] | null>(null);

  React.useEffect(() => {
    let alive = true;
    dbOp<DecisionRow[]>('decision/list', { limit: 8 })
      .then((d) => { if (alive) setRows(d); })
      .catch(() => { if (alive) setRows(null); });
    return () => { alive = false; };
  }, []);

  return (
    <section className="card flex flex-col min-h-0">
      <div className="card-head">
        <h3>Decision trace</h3>
        <span className="grow" />
        <span className="pill" data-tone={rows?.length ? 'acc' : undefined}>
          {rows?.length ? 'from agent.db' : 'empty'}
        </span>
      </div>
      <div className="os-scroll flex-1 min-h-0 overflow-y-auto">
        {rows === null && <div className="row"><span className="dot" /><span>Trace unreadable — the database did not answer.</span></div>}
        {rows?.length === 0 && (
          <div className="row">
            <span className="dot" />
            <span>No decision has been recorded yet. The agent writes one whenever it chooses between alternatives.</span>
          </div>
        )}
        {rows?.map((d) => (
          <div className="row" key={d.id}>
            <span className="dot" data-live={d.reversible ? 'true' : undefined} />
            <span className="grow truncate" title={d.question + ' → ' + d.chosen}>
              {d.chosen || d.question}
            </span>
            <span className="pill" data-tone={d.reversible ? 'ok' : 'bad'}>
              {d.reversible ? 'reversible' : 'irreversible'}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function QuickActions({ revitLive, providerName }: { revitLive: boolean | null; providerName: string | null }) {
  const navigate = useNavigate();

  return (
    <section className="card flex flex-col gap-2 p-3 min-h-0">
      <h3 style={{ margin: 0, fontSize: 12.5, fontWeight: 600 }}>Continue</h3>
      <button type="button" className="quick" onClick={() => navigate('/chat')}>
        <span className="dot" data-live="true" />
        <span>
          <b>Open the chat</b>
          <span>brief → spatial program → Revit plan</span>
        </span>
      </button>
      <button type="button" className="quick" onClick={() => navigate('/design')}>
        <span className="dot" />
        <span>
          <b>Analyze a brief</b>
          <span>requirements, adjacency, areas</span>
        </span>
      </button>
      <button type="button" className="quick" onClick={() => navigate('/settings')}>
        <span className="dot" data-live={providerName ? 'true' : undefined} />
        <span>
          <b>AI providers</b>
          <span>{providerName ? providerName + ' is enabled' : 'no provider enabled yet'}</span>
        </span>
      </button>
      <button type="button" className="quick" onClick={() => navigate('/workspace3d')}>
        <span className="dot" data-live={revitLive ? 'true' : undefined} />
        <span>
          <b>Revit bridge · port 8083</b>
          <span>{revitLive == null ? 'checking…' : revitLive ? 'reachable — models can be built' : 'offline — launch Revit to build'}</span>
        </span>
      </button>
    </section>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const projects = useProjectStore((s) => s.projects);
  const loadProjects = useProjectStore((s) => s.loadProjects);
  const provider = useSettingsStore((s) =>
    s.settings.aiProviders.find((p) => p.enabled && (p.models || []).some((m) => m.enabled))
  );
  const [revitLive, setRevitLive] = React.useState<boolean | null>(null);

  React.useEffect(() => { void loadProjects(); }, [loadProjects]);

  // Real Revit bridge ping (WS 8083) — never a hardcoded status.
  React.useEffect(() => {
    let alive = true;
    const ping = () => {
      window.electronAPI.testIntegration('revit', 8083)
        .then((r) => { if (alive) setRevitLive(!!r.connected); })
        .catch(() => { if (alive) setRevitLive(false); });
    };
    void ping();
    const iv = window.setInterval(ping, 30000);
    return () => { alive = false; window.clearInterval(iv); };
  }, []);

  return (
    <div className="page">
      <ConceptSnapshot />
      <LedgerTiles />

      <div className="grid min-h-0" style={{ gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)', gap: 10 }}>
        <DecisionTrace />
        <QuickActions revitLive={revitLive} providerName={provider?.name || null} />
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Recent projects</h3>
          <span className="grow" />
          <button type="button" className="os-btn ghost" onClick={() => navigate('/projects')}>
            All projects
          </button>
        </div>
        {projects.length === 0 ? (
          <div className="row">
            <span className="dot" />
            <span>No projects yet — create one to give the workspace something to work on.</span>
          </div>
        ) : (
          projects.slice(0, 4).map((p: { id: string; name: string; files?: unknown[]; agentRuns?: unknown[] }) => (
            <div className="row" key={p.id}>
              <span className="dot" />
              <span className="grow truncate">{p.name}</span>
              <span className="pill os-num">{(p.files || []).length} files</span>
              <span className="pill os-num">{(p.agentRuns || []).length} runs</span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
