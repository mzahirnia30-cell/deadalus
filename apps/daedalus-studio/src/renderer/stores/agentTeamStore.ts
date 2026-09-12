import { create } from 'zustand';
import { AGENT_TEAM, AgentDefinition } from '../services/agentRegistry';
import { runAudit, AuditResult } from '../services/domAuditors';
import { detectProviderFromKey } from '../../main/providerModels';
import type { ProviderConfig } from '../types/electron';

export interface TeamTask {
  title: string;
  action: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: string;
}

export interface TeamRun {
  agentId: string;
  agentName: string;
  status: 'running' | 'completed' | 'failed';
  tasks: TeamTask[];
  findings?: AuditResult['findings'];
  score?: number;
  error?: string;
  startedAt: string;
  durationMs?: number;
}

interface AgentTeamState {
  runs: TeamRun[];
  isRunning: boolean;
  runAgent: (agent: AgentDefinition, target?: string) => Promise<TeamRun>;
  clearRuns: () => void;
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const useAgentTeamStore = create<AgentTeamState>((set, get) => ({
  runs: [],
  isRunning: false,

  runAgent: async (agent) => {
    if (get().isRunning) throw new Error('An agent is already running');
    set({ isRunning: true });

    const run: TeamRun = {
      agentId: agent.id,
      agentName: agent.name,
      status: 'running',
      tasks: agent.plan.map((s) => ({ title: s.title, action: s.action, status: 'pending' })),
      startedAt: new Date().toISOString(),
    };
    set((s) => ({ runs: [run, ...s.runs] }));

    const started = performance.now();
    // Provider-audit findings accumulate across steps; assigned to the run at the end.
    const providerAudit: { findings: NonNullable<AuditResult['findings']> } = { findings: [] };
    const enabledProviders = async (): Promise<Array<Record<string, unknown>>> => {
      const settings = await window.electronAPI.getSettings();
      const list = Array.isArray(settings.aiProviders) ? (settings.aiProviders as Array<Record<string, unknown>>) : [];
      return list.filter((p) => p && p.enabled !== false);
    };
    // Mutate the run object in place and copy the array: object-identity matching
    // breaks after the first spread-update, silently freezing the UI mid-run.
    const update = (patch: Partial<TeamRun>) => {
      Object.assign(run, patch);
      set((s) => ({ runs: [...s.runs] }));
    };

    try {
      for (let i = 0; i < run.tasks.length; i++) {
        run.tasks = run.tasks.map((t, j) => (j === i ? { ...t, status: 'running' as const } : t));
        update({ tasks: [...run.tasks] });

        const step = agent.plan[i];
        let stepResult = '';

        // Per-step isolation: a failing MCP step must not kill the whole run.
        // Errors land as visible text on the failed task instead of an opaque toast.
        const runStep = async (fn: () => Promise<string>): Promise<string> => {
          try {
            return await fn();
          } catch (err) {
            throw err instanceof Error ? err : new Error(String(err));
          }
        };

        try {
          if (agent.kind === 'dom-audit' && agent.auditId) {
            // Steps stream while the audit runs once at the end; show per-step context
            if (i === run.tasks.length - 1) {
              const result = runAudit(agent.auditId);
              run.findings = result.findings;
              run.score = result.score;
              stepResult = result.findings.length + ' finding(s), score ' + result.score + '/100 (' + result.durationMs + 'ms)';
            } else {
              stepResult = 'ready';
            }
          } else if (agent.kind === 'mcp' && agent.mcpServer) {
            if (i === 0) {
              const status = await window.electronAPI.mcpStatus(agent.mcpServer);
              stepResult = status.known ? 'server defined: ' + status.command : 'unknown server';
            } else if (i === 1) {
              const tools = await window.electronAPI.listMCPTools(agent.mcpServer);
              stepResult = tools.length + ' tools: ' + tools.slice(0, 5).map((t) => t.name).join(', ') + (tools.length > 5 ? '...' : '');
            } else if (i === run.tasks.length - 1) {
              // Args come from the agent definition (single source of truth).
              const args: Record<string, unknown> = agent.mcpArgs ? { ...agent.mcpArgs } : {};
              const res = await window.electronAPI.callMCP(agent.mcpServer, agent.mcpTool!, args);
              stepResult = res.text.slice(0, 800);
            } else {
              stepResult = 'ok';
            }
          } else if (agent.kind === 'provider-audit') {
            // Real IPC work per step: discovery + connectivity via the same
            // handlers Settings uses. Findings record failures verbatim -
            // a provider that cannot be checked is reported, never skipped.
            if (i === 0) {
              const providers = await enabledProviders();
              stepResult = providers.length
                ? providers.length + ' provider(s) configured: ' + providers.map((p) => String(p.name || p.type)).join(', ')
                : 'no providers configured';
            } else if (i === 1) {
              const providers = await enabledProviders();
              const withKeys = providers.filter((p) => typeof p.apiKey === 'string' && p.apiKey);
              const unknownPrefix = withKeys.filter((p) => !detectProviderFromKey(p.apiKey as string));
              stepResult = withKeys.length
                ? withKeys.length + ' key(s) present; ' + unknownPrefix.length + ' use no known prefix (crsr_...); cursor-typed providers: ' + providers.filter((p) => p.type === 'cursor').length
                : 'no API keys stored';
            } else if (i === 2) {
              const providers = await enabledProviders();
              const results = await Promise.all(providers.map(async (p) => {
                const r = await window.electronAPI.aiListModels({ type: p.type as ProviderConfig['type'], baseUrl: (p.baseUrl as string) || '', apiKey: (p.apiKey as string) || '', model: '' });
                return { name: String(p.name || p.type), error: r.error, count: r.models.length };
              }));
              for (const r of results) {
                if (r.error) {
                  providerAudit.findings.push({ severity: 'warning', title: r.name + ': model discovery failed', selector: 'ai:list-models', detail: r.error, fix: 'Check the API key and base URL, then re-run Fetch Models in Settings.' });
                }
              }
              stepResult = results.length
                ? results.map((r) => (r.error ? r.name + ': FAILED - ' + r.error.slice(0, 120) : r.name + ': ' + r.count + ' models')).join(' | ')
                : 'no providers configured';
            } else if (i === 3) {
              const providers = await enabledProviders();
              const results = await Promise.all(providers.map(async (p) => {
                const r = await window.electronAPI.aiTestConnection({ type: p.type as ProviderConfig['type'], baseUrl: (p.baseUrl as string) || '', apiKey: (p.apiKey as string) || '', model: '' });
                return { name: String(p.name || p.type), connected: r.connected, latency: r.latency, error: r.error };
              }));
              for (const r of results) {
                if (!r.connected) {
                  providerAudit.findings.push({ severity: 'warning', title: r.name + ': connection failed', selector: 'ai:test-connection', detail: r.error || 'no response', fix: 'Test Connection in Settings shows the same error with context.' });
                }
              }
              stepResult = results.length
                ? results.map((r) => (r.connected ? r.name + ': reachable ' + r.latency + 'ms' : r.name + ': UNREACHABLE')).join(' | ')
                : 'no providers configured';
            } else {
              run.findings = providerAudit.findings;
              stepResult = providerAudit.findings.length + ' finding(s); every configured provider was exercised - nothing skipped.';
            }
          } else {
          // analysis agents: deterministic DOM observations
          if (i === run.tasks.length - 1) {
            const counts = {
              buttons: document.querySelectorAll('button').length,
              inputs: document.querySelectorAll('input, select, textarea').length,
              headings: document.querySelectorAll('h1, h2, h3').length,
              images: document.querySelectorAll('img, svg').length,
            };
            stepResult = 'DOM inventory on ' + location.hash + ': ' + JSON.stringify(counts);
          } else {
            stepResult = 'observed ' + location.hash;
          }
        }
        } catch (stepErr) {
          const message = stepErr instanceof Error ? stepErr.message : String(stepErr);
          run.tasks = run.tasks.map((t, j) => (j === i ? { ...t, status: 'failed' as const, result: 'ERROR: ' + message } : t));
          update({ tasks: [...run.tasks] });
          // The step failure is recorded on the task; the run fails at the end
          // with a summary instead of aborting mid-run with an opaque toast.
          run.error = 'step ' + (i + 1) + ' failed: ' + message;
          break;
        }

        run.tasks = run.tasks.map((t, j) => (j === i ? { ...t, status: 'completed' as const, result: stepResult } : t));
        update({ tasks: [...run.tasks] });
        await wait(160);
      }

      const anyFailed = run.tasks.some((t) => t.status === 'failed');
      const finished: TeamRun = {
        ...run,
        status: anyFailed ? 'failed' : 'completed',
        durationMs: Math.round(performance.now() - started),
      };
      set((s) => ({ isRunning: false, runs: s.runs.map((r) => (r === run ? finished : r)) }));
      return finished;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const failed: TeamRun = {
        ...run,
        status: 'failed',
        error: message,
        durationMs: Math.round(performance.now() - started),
        tasks: run.tasks.map((t) => (t.status === 'running' ? { ...t, status: 'failed' as const } : t)),
      };
      set((s) => ({ isRunning: false, runs: s.runs.map((r) => (r === run ? failed : r)) }));
      return failed;
    }
  },

  clearRuns: () => set({ runs: [] }),
}));
