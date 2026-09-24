import { create } from 'zustand';
import { runArchitecturalAgent } from '../services/agentEngine';

// Types
export interface Task {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  progress?: number;
  result?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface AgentRun {
  id: string;
  projectId?: string;
  goal: string;
  status: 'idle' | 'planning' | 'executing' | 'validating' | 'completed' | 'failed';
  plan: Task[];
  currentTaskIndex: number;
  observations: string[];
  tools: string[];
  result?: string;
  error?: string;
  startedAt: string;
  completedAt?: string;
  metadata: {
    tokensUsed?: number;
    duration?: number;
    model?: string;
  };
}

// Store interface
interface AgentState {
  currentRun: AgentRun | null;
  runHistory: AgentRun[];
  isRunning: boolean;
  error: string | null;
  cancelled: boolean;

  // Actions
  startRun: (goal: string, projectId?: string) => Promise<AgentRun>;
  cancelRun: () => Promise<void>;
  getRunStatus: () => Promise<void>;
  loadRunHistory: (projectId?: string) => Promise<void>;
  clearError: () => void;
}

// Create store
export const useAgentStore = create<AgentState>((set, get) => ({
  currentRun: null,
  runHistory: [],
  isRunning: false,
  error: null,
  cancelled: false,

  startRun: async (goal, projectId) => {
    set({ isRunning: true, error: null, cancelled: false });

    const run: AgentRun = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2),
      projectId,
      goal,
      status: 'planning',
      plan: [],
      currentTaskIndex: 0,
      observations: [],
      tools: [],
      startedAt: new Date().toISOString(),
      metadata: {},
    };

    set({ currentRun: run });

    const applyProgress = (p: { plan: Task[]; currentTaskIndex: number; observations: string[] }) => {
      set((state) => ({
        currentRun: state.currentRun
          ? {
              ...state.currentRun,
              status: 'executing',
              plan: p.plan,
              currentTaskIndex: p.currentTaskIndex,
              observations: p.observations,
            }
          : null,
      }));
    };

    try {
      // Run the real deterministic architectural engine (no LLM required).
      const output = await runArchitecturalAgent(
        goal,
        applyProgress,
        'built-in deterministic engine',
        () => get().cancelled
      );

      const completed: AgentRun = {
        ...run,
        plan: output.plan as Task[],
        currentTaskIndex: output.plan.length,
        observations: output.observations,
        status: 'completed',
        result: output.result,
        completedAt: new Date().toISOString(),
        metadata: {
          tokensUsed: output.tokensUsed,
          duration: output.duration,
          model: output.model,
        },
      };

      set((state) => ({
        currentRun: completed,
        runHistory: [completed, ...state.runHistory],
        isRunning: false,
      }));

      return completed;
    } catch (error) {
      if (get().cancelled) {
        set((state) => ({
          currentRun: state.currentRun
            ? { ...state.currentRun, status: 'failed', error: 'Cancelled by user' }
            : null,
          isRunning: false,
        }));
        return run;
      }
      const message = error instanceof Error ? error.message : 'Execution failed';
      set((state) => ({
        currentRun: state.currentRun
          ? { ...state.currentRun, status: 'failed', error: message }
          : null,
        isRunning: false,
        error: message,
      }));
      throw error;
    }
  },

  cancelRun: async () => {
    const { currentRun } = get();
    if (!currentRun) return;

    set({ cancelled: true });
    set((state) => ({
      currentRun: state.currentRun
        ? { ...state.currentRun, status: 'failed', error: 'Cancelled by user' }
        : null,
      isRunning: false,
    }));
  },

  getRunStatus: async () => {
    const { currentRun } = get();
    if (!currentRun) return;

    try {
      const status = await window.electronAPI.getAgentStatus(currentRun.id);
      set((state) => ({
        currentRun: state.currentRun
          ? { ...state.currentRun, ...(status as Partial<AgentRun>) }
          : null,
      }));
    } catch (error) {
      console.error('Failed to get run status:', error);
    }
  },

  loadRunHistory: async (projectId) => {
    // TODO: Implement loading run history
    set({ runHistory: [] });
  },

  clearError: () => set({ error: null }),
}));
