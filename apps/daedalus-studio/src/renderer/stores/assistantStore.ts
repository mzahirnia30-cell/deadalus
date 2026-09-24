import { create } from 'zustand';
import { AIService, resolveProvider } from '../services/aiService';
import {
  analyzeBriefDeterministic,
  briefAnalysisToMarkdown,
  type BriefAnalysis,
} from '../services/briefEngine';
import type { ChatResult } from '../types/electron';

export interface AssistantRun {
  id: string;
  brief: string;
  status: 'idle' | 'analyzing' | 'completed' | 'failed' | 'cancelled';
  analysis?: BriefAnalysis;      // deterministic - always present on success
  narrative?: ChatResult;        // optional LLM layer (only with a provider)
  narrativeError?: string;
  error?: string;
  startedAt: string;
  completedAt?: string;
}

interface AssistantState {
  currentRun: AssistantRun | null;
  history: AssistantRun[];
  isAnalyzing: boolean;
  isNarrating: boolean;
  error: string | null;

  analyzeBrief: (brief: string, context?: {
    projectName?: string;
    projectType?: string;
    siteInfo?: string;
    constraints?: string[];
  }) => Promise<AssistantRun>;
  addNarrative: () => Promise<void>;
  clearCurrent: () => void;
  clearError: () => void;
}

const NARRATIVE_PROMPT = (md: string, brief: string) => [
  'You are a senior architect. Below is a DETERMINISTIC brief analysis that was computed by exact',
  'rules (area balancing, FAR, code checks, cost arithmetic). Do NOT recompute or change any number.',
  'Your job: write a concise design narrative that INTERPRETS these results for the client:',
  '- design concept direction (2-3 sentences)',
  '- which massing alternative you recommend and why (use the computed numbers)',
  '- key risks and what to confirm next (reference the open questions)',
  'Keep it under 350 words. Plain prose, no headers.',
  '',
  'CLIENT BRIEF: ' + brief,
  '',
  'DETERMINISTIC ANALYSIS:',
  md,
].join(String.fromCharCode(10));

export const useAssistantStore = create<AssistantState>((set, get) => ({
  currentRun: null,
  history: [],
  isAnalyzing: false,
  isNarrating: false,
  error: null,

  analyzeBrief: async (brief, context) => {
    set({ error: null });
    const run: AssistantRun = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      brief,
      status: 'analyzing',
      startedAt: new Date().toISOString(),
    };
    set({ currentRun: run, isAnalyzing: true });

    try {
      // 1. Deterministic analysis - always runs, no provider needed
      const analysis = analyzeBriefDeterministic(brief, {
        siteInfo: context?.siteInfo,
        constraints: context?.constraints,
      });
      const completed: AssistantRun = {
        ...run,
        status: 'completed',
        analysis,
        completedAt: new Date().toISOString(),
      };
      set((state) => ({
        currentRun: completed,
        isAnalyzing: false,
        history: [completed, ...state.history].slice(0, 20),
      }));
      return completed;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Analysis failed';
      const failed: AssistantRun = { ...run, status: 'failed', error: message, completedAt: new Date().toISOString() };
      set((state) => ({ currentRun: failed, isAnalyzing: false, error: message, history: [failed, ...state.history].slice(0, 20) }));
      throw error;
    }
  },

  addNarrative: async () => {
    const run = get().currentRun;
    if (!run?.analysis || get().isNarrating) return;
    set({ isNarrating: true, error: null });
    try {
      const settings = await window.electronAPI.getSettings();
      const service = new AIService(resolveProvider(settings));
      const md = briefAnalysisToMarkdown(run.analysis);
      const result = await service.chat([{ role: 'user', content: NARRATIVE_PROMPT(md, run.brief) }]);
      const withNarrative: AssistantRun = { ...run, narrative: result };
      set((state) => ({
        isNarrating: false,
        currentRun: withNarrative,
        history: state.history.map((h) => (h.id === withNarrative.id ? withNarrative : h)),
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Narrative failed';
      set((state) => ({
        isNarrating: false,
        currentRun: state.currentRun ? { ...state.currentRun, narrativeError: message } : null,
      }));
    }
  },

  clearCurrent: () => set({ currentRun: null }),
  clearError: () => set({ error: null }),
}));
