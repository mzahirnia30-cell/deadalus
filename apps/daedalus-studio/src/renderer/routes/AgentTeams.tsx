import React, { useState } from 'react';
import { AGENT_TEAM, AgentDefinition } from '../services/agentRegistry';
import { useAgentTeamStore } from '../stores/agentTeamStore';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { useToast, ToastContainer } from '../components/shared/Toast';

const kindLabels: Record<string, string> = {
  'dom-audit': 'Live DOM audit',
  mcp: 'MCP server',
  analysis: 'Deterministic analysis',
  'provider-audit': 'Provider audit',
  code: 'Real shell (dotnet)',
};

function AgentCard({ agent, onRun, busy, selected, onSelect }: { agent: AgentDefinition; onRun: (a: AgentDefinition) => void; busy: boolean; selected: boolean; onSelect: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    // v1.12: only the agent that is actually running shows a spinner. The old
    // version passed "any agent is running" down as `loading`, so all thirteen
    // cards span at once and the whole board looked stuck.
    <Card className={'h-full' + (selected ? ' ring-1 ring-primary-400' : '')}>
      <CardHeader
        actions={
          <Button size="sm" loading={busy} disabled={busy} onClick={() => { onSelect(); onRun(agent); }}>
            Run
          </Button>
        }
      >
        <div className="flex items-center gap-3 min-w-0 cursor-pointer" onClick={onSelect} title="Select this agent's run">
          <span
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[10px] font-bold text-white shrink-0"
            style={{ backgroundColor: agent.color }}
            aria-hidden="true"
          >
            {agent.icon}
          </span>
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base truncate">{agent.name}</CardTitle>
            <p className="text-xs text-surface-400 truncate">{kindLabels[agent.kind]} - {agent.source}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-surface-600">{agent.mission}</p>
        <button className="text-xs text-primary-600 hover:underline mt-2" onClick={() => setOpen(!open)}>
          {open ? 'Hide plan' : 'Show plan (' + agent.plan.length + ' steps)'}
        </button>
        {open && (
          <ol className="mt-2 space-y-1.5 list-decimal list-inside">
            {agent.plan.map((s, i) => (
              <li key={i} className="text-xs text-surface-600">
                <span className="font-medium text-surface-800">{s.title}</span>
                <span className="block text-surface-400 ml-4">{s.action}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

export function AgentTeams() {
  const { runs, runningAgentIds, runAgent, runAllAgents } = useAgentTeamStore();
  const isRunning = runningAgentIds.size > 0;
  const { toast, toasts, removeToast } = useToast();
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);

  const handleRun = async (agent: AgentDefinition) => {
    try {
      setSelectedAgent(agent.id);
      toast.info(agent.name + ' starting...');
      const run = await runAgent(agent);
      if (run.status === 'completed') {
        toast.success(agent.name + ' finished: score ' + (run.score !== undefined ? run.score + '/100' : 'n/a'));
      } else {
        toast.error(agent.name + ' failed: ' + (run.error || 'unknown error'));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Run failed');
    }
  };

  const detailRun = selectedAgent ? runs.find((r) => r.agentId === selectedAgent) || runs[0] : runs[0];

  const handleRunAll = async () => {
    toast.info('Running all ' + AGENT_TEAM.length + ' agents…');
    const results = await runAllAgents();
    const failed = results.filter((r) => r.status === 'failed').length;
    if (failed) toast.error(failed + ' agent(s) failed — open one to read its real error');
    else toast.success('All ' + results.length + ' agents completed');
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-surface-900 mb-2">Agent Teams</h1>
          <p className="text-surface-500 max-w-2xl">
            Every skill in this repo is an agent with a concrete work plan. UI agents audit the live DOM; MCP agents
            call a real tool on a real server and report what came back.
          </p>
        </div>
        <Button size="sm" loading={isRunning} disabled={isRunning} onClick={() => void handleRunAll()}>
          Run all
        </Button>
      </div>

      {/* Team grid — every card stays clickable; only the running one spins. */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-8">
        {AGENT_TEAM.map((agent) => (
          <AgentCard
            key={agent.id}
            agent={agent}
            onRun={(a) => void handleRun(a)}
            busy={runningAgentIds.has(agent.id)}
            selected={selectedAgent === agent.id}
            onSelect={() => setSelectedAgent(agent.id)}
          />
        ))}
      </div>

      {/* Latest run detail */}
      {detailRun && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>
              Run detail: {detailRun.agentName}
              <span
                className={
                  'ml-3 px-2 py-0.5 rounded text-xs font-medium align-middle ' +
                  (detailRun.status === 'completed' ? 'bg-success/10 text-success' : detailRun.status === 'failed' ? 'bg-error/10 text-error' : 'bg-primary-100 text-primary-600')
                }
              >
                {detailRun.status}
              </span>
            </CardTitle>
            {detailRun.durationMs !== undefined && (
              <span className="text-xs text-surface-400">{detailRun.durationMs}ms</span>
            )}
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {detailRun.tasks.map((t, i) => (
                <div key={i} className="flex items-start gap-3 p-2 rounded bg-surface-50">
                  <span
                    className={
                      'w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 mt-0.5 ' +
                      (t.status === 'completed' ? 'bg-success text-white' : t.status === 'running' ? 'bg-primary-500 text-white' : t.status === 'failed' ? 'bg-error text-white' : 'bg-surface-200 text-surface-500')
                    }
                  >
                    {t.status === 'completed' ? 'ok' : t.status === 'failed' ? '!' : i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-surface-800">{t.title}</p>
                    <p className="text-xs text-surface-500">{t.action}</p>
                    {t.result && <p className="text-xs text-surface-700 mt-1 font-mono whitespace-pre-wrap">{t.result}</p>}
                  </div>
                </div>
              ))}
            </div>

            {detailRun.error && (
              <div className="mt-3 p-3 bg-error/5 border border-error/20 rounded-lg text-sm text-error">{detailRun.error}</div>
            )}

            {detailRun.findings && detailRun.findings.length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-surface-700 mb-2">Findings ({detailRun.findings.length})</p>
                <div className="space-y-2 max-h-96 overflow-y-auto scrollbar-thin">
                  {detailRun.findings.map((f, i) => (
                    <div
                      key={i}
                      className={
                        'p-2.5 rounded border text-sm ' +
                        (f.severity === 'critical' ? 'bg-error/5 border-error/20' : f.severity === 'warning' ? 'bg-warning/5 border-warning/20' : 'bg-surface-50 border-surface-200')
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-surface-800">{f.title}</span>
                        <span className="text-[10px] font-mono text-surface-400 shrink-0">{f.selector}</span>
                      </div>
                      <p className="text-xs text-surface-600 mt-1">{f.detail}</p>
                      {f.fix && <p className="text-xs text-primary-600 mt-1">Fix: {f.fix}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
