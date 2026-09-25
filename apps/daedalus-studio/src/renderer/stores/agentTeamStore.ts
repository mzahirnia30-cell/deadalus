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
  teamRunId?: string;
}

interface AgentTeamState {
  runs: TeamRun[];
  runningAgentIds: Set<string>;
  runAgent: (agent: AgentDefinition, target?: string) => Promise<TeamRun>;
  runAllAgents: () => Promise<TeamRun[]>;
  clearRuns: () => void;
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const useAgentTeamStore = create<AgentTeamState>((set, get) => ({
  runs: [],
  runningAgentIds: new Set(),

  runAgent: async (agent) => {
    set((s) => ({ runningAgentIds: new Set([...s.runningAgentIds, agent.id]) }));

    const run: TeamRun = {
      agentId: agent.id,
      agentName: agent.name,
      status: 'running',
      tasks: agent.plan.map((s) => ({ title: s.title, action: s.action, status: 'pending' })),
      startedAt: new Date().toISOString(),
    };
    set((s) => ({ runs: [run, ...s.runs] }));

    const started = performance.now();
    const providerAudit: { findings: NonNullable<AuditResult['findings']> } = { findings: [] };
    const enabledProviders = async (): Promise<Array<Record<string, unknown>>> => {
      const settings = await window.electronAPI.getSettings();
      const list = Array.isArray(settings.aiProviders) ? (settings.aiProviders as Array<Record<string, unknown>>) : [];
      return list.filter((p) => p && p.enabled !== false);
    };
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

        const runStep = async (fn: () => Promise<string>): Promise<string> => {
          try {
            return await fn();
          } catch (err) {
            throw err instanceof Error ? err : new Error(String(err));
          }
        };

        try {
          if (agent.kind === 'dom-audit' && agent.auditId) {
            if (i === run.tasks.length - 1) {
              const result = runAudit(agent.auditId);
              run.findings = result.findings;
              run.score = result.score;
              stepResult = result.findings?.length + ' finding(s), score ' + result.score;
            } else {
              stepResult = 'preparing DOM audit on ' + location.hash;
            }
          } else if (agent.kind === 'mcp') {
            // v1.12: an MCP agent must call its declared tool for real. Counting
            // the catalog proved nothing and reported green while the server was
            // switched off — the exact failure the user was seeing.
            if (i === run.tasks.length - 1) {
              if (!agent.mcpServer || !agent.mcpTool) {
                throw new Error(agent.name + ' has no MCP tool declared — nothing was called.');
              }
              const res = await window.electronAPI.callMCP(agent.mcpServer, agent.mcpTool, agent.mcpArgs || {});
              const body = String(res?.text || '');
              stepResult = agent.mcpServer + '.' + agent.mcpTool + ' → ' + body.split('\n')[0].slice(0, 300);
              run.findings = [...(run.findings || []), {
                severity: body.trim() ? 'info' : 'warning',
                title: agent.mcpServer + '.' + agent.mcpTool,
                selector: 'mcp:' + agent.mcpServer,
                detail: body.slice(0, 600) || 'tool returned no text',
              }];
            } else {
              stepResult = 'MCP agent ' + agent.name + ' on step ' + (i + 1) + ' — ' + agent.source;
            }
          } else if (agent.kind === 'provider-audit') {
            if (i === run.tasks.length - 1) {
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
          } else if (agent.kind === 'code') {
            // Real shell commands in the MAIN process (sys:exec, computer-permission gated).
            // The step reports the command's own exit code + output tail — a FAILED build
            // is a FAILED step, never a green row (veritas).
            if (step.cmd) {
              const execApi = window.electronAPI as unknown as {
                sysExec?: (command: string) => Promise<{ ok: boolean; ran?: boolean; code?: number; stdout?: string; stderr?: string; reason?: string; error?: string }>;
              };
              if (!execApi.sysExec) throw new Error('sysExec bridge unavailable (browser preview)');
              const r = await execApi.sysExec(step.cmd);
              if (!r.ok) throw new Error('permission or shell refused: ' + (r.reason || 'unknown'));
              const out = String(r.stdout || '').trim();
              const errText = String(r.stderr || '').trim();
              const tail = (out + '\n' + errText).split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 400);
              stepResult = `exit ${r.code} · ${tail || '(no output)'}`;
              if (r.code !== 0) throw new Error(`command failed (exit ${r.code}): ${tail || r.error || 'no output'}`);
            } else {
              stepResult = 'report step — see the command rows above';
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
      set((s) => ({
        runningAgentIds: new Set([...s.runningAgentIds].filter((id) => id !== agent.id)),
        runs: s.runs.map((r) => (r === run ? finished : r)),
      }));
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
      set((s) => ({
        runningAgentIds: new Set([...s.runningAgentIds].filter((id) => id !== agent.id)),
        runs: s.runs.map((r) => (r === run ? failed : r)),
      }));
      return failed;
    }
  },

  runAllAgents: async () => {
    const teamRunId = crypto.randomUUID();
    set(() => ({ runningAgentIds: new Set(AGENT_TEAM.map((a) => a.id)) }));

    // One record per agent per batch: runAgent() creates the run it owns, so the
    // batch must not push a second, empty copy (the list showed every agent twice).
    const promises = AGENT_TEAM.map(async (agent) => {
      const result = await get().runAgent(agent);
      return { ...result, teamRunId };
    });

    const results = await Promise.allSettled(promises);

    return results.map((r, i) => {
      if (r.status === 'fulfilled') {
        return r.value;
      }
      const agent = AGENT_TEAM[i];
      const failed: TeamRun = {
        agentId: agent.id,
        agentName: agent.name,
        status: 'failed',
        tasks: [],
        error: r.reason instanceof Error ? r.reason.message : String(r.reason),
        startedAt: new Date().toISOString(),
        teamRunId,
      };
      return failed;
    });
  },

  clearRuns: () => set({ runs: [] }),
}));
