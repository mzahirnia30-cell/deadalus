// chatStore — conversations, concurrent streaming runs, tool-executing agent
// loop, and the deterministic design autopilot. One store; the UI renders its
// state. Honest failures everywhere; nothing is faked.
import { create } from 'zustand';
import { BUILTIN_FREE_MODELS, BUILTIN_FREE_PROVIDER, isBuiltinProvider, resolveProvider } from '../services/aiService';
import { detectDesignIntent, runDesignAgent, designVerdict, type DesignTurnData } from '../services/agentRouter';
import { executeCommand } from '../services/slashCommands';
import { runAgentLoop, buildSystemPrompt, setFullHistoryProvider, type ToolStep, type GeneratedImageTurn } from '../services/agentLoop';
import { loadPermissions } from '../services/permissions';
import { auditTurn } from '../services/cognition/veritas';
import { superviseTask } from '../services/cognition/supervisors';
import { offlineFallbackFor, offlineSwitchNote, type LocalCopilotSettings } from '../services/offlineCopilot';
import type { ChatMessage, StreamEvent, ProviderConfig } from '../types/electron';
import { estimateTokens, ContextCache } from '../services/tokenEngine';
import { contextEngine, compilePrompt, traceContext, traceToken } from '../services/cognitiveEngine';
import {
  DEFAULT_TASK_MODE, decomposePrompt, fallbackSuggestions, modeLabel, parseSuggestions, parseTasks, agentQuestion,
  phasesFor, singleTask, taskDirective, taskReport, type TaskItem, type TaskMode,
} from '../services/taskRunner';

type LoopDesign = Awaited<ReturnType<typeof runAgentLoop>>['design'];

export type StepItem =
  | { kind: 'tool'; name: string; args?: unknown; summary?: string; ok?: boolean; detail?: string; at: string }
  | { kind: 'status'; text: string; at: string }
  | { kind: 'phase'; label: string; at: string };

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  at: string;
  model?: string;
  tokens?: number;
  latency?: number;
  error?: boolean;
  design?: DesignTurnData; // attached when this turn carries a real deterministic design
  image?: GeneratedImageTurn; // attached when this turn generated a real image
  /** Data URLs the user attached to this message. */
  images?: string[];
  steps?: StepItem[]; // frozen process-panel entries for finished turns
  suggestions?: string[]; // Task mode: 2–4 clickable next steps, model- or rule-derived
  /** Veritas (v1.9): honesty stamp text, present only when the truth switch is ON. */
  veritas?: { summary: 'verified' | 'unverified' | 'contradicted'; stamp: string };
}

export interface ChatConversation {
  id: string;
  title: string;
  messages: ChatTurn[];
  createdAt: string;
  updatedAt: string;
  /** Task mode: the run's own task list, with its live status. */
  tasks?: TaskItem[];
}

interface RunState {
  runId: string | null; // main-process stream run id (null for local runs)
  liveText: string; // streamed answer text
  steps: StepItem[];
  stopRequested: boolean;
  status?: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress?: number;
  statusMessage?: string;
}

export type { RunState };

interface PendingMessage {
  text: string;
  images?: string[];
  /** true when queued while task mode was on — drains through sendTask. */
  asTask: boolean;
}

interface AgentQuestion {
  question: string;
  options: string[];
  convId: string;
}

interface ChatState {
  conversations: ChatConversation[];
  activeId: string;
  runs: Record<string, RunState>; // keyed by conversationId — concurrent runs OK
  /** Messages typed while this conversation was busy — auto-sent on finish. */
  pendingByConv: Record<string, PendingMessage[]>;
  /** The agent's open option-question for a conversation (ask_user tool). */
  agentQuestion: AgentQuestion | null;
  error: string | null;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  newConversation: () => string;
  selectConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
  clearActive: () => void;
  /** `images` are data URLs the user attached (paste / drop / pick). */
  send: (text: string, context?: string, images?: string[]) => Promise<void>;
  /** Task mode: define tasks for the brief, then plan/build/plan+build them. */
  sendTask: (brief: string) => Promise<void>;
  stopRun: (conversationId?: string) => Promise<void>;
  /** Queue a message for this conversation while a run is active. */
  queueMessage: (text: string, images?: string[], asTask?: boolean) => void;
  /** Answer the agent's open question (option label or free text). */
  answerAgentQuestion: (convId: string, answer: string) => void;
  /** Dismiss the agent's question without answering. */
  dismissAgentQuestion: () => void;
  /** Drain one queued message after a run finishes. Returns true if drained. */
  drainPending: (convId: string) => boolean;
  /** null = plain chat; a TaskMode = the brief is decomposed and run as tasks. */
  taskMode: TaskMode | null;
  setTaskMode: (mode: TaskMode | null) => void;
}

const MAX_PERSISTED_MESSAGES = 200;
const MAX_CONVERSATIONS = 50;

const now = () => new Date().toISOString();

function uid(prefix: string): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- Persistence (shape v2: conversations[]; v1 chatHistory migrated once) ----

function emptyConversation(): ChatConversation {
  return { id: uid('c'), title: 'New chat', messages: [], createdAt: now(), updatedAt: now() };
}

function isTaskItem(t: unknown): t is TaskItem {
  return !!t && typeof t === 'object'
    && typeof (t as TaskItem).title === 'string'
    && typeof (t as TaskItem).prompt === 'string';
}

function isChatTurn(m: unknown): m is ChatTurn {
  return !!m && typeof m === 'object' &&
    typeof (m as ChatTurn).content === 'string' &&
    ((m as ChatTurn).role === 'user' || (m as ChatTurn).role === 'assistant');
}

function migrateConversations(raw: Record<string, unknown>): { conversations: ChatConversation[]; migrated: boolean } {
  const existing = raw.chatConversations;
  if (Array.isArray(existing) && existing.length) {
    return {
      conversations: existing
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c) => ({
          id: typeof c.id === 'string' && c.id ? c.id : uid('c'),
          title: typeof c.title === 'string' && c.title ? c.title : 'Untitled',
          messages: Array.isArray(c.messages) ? (c.messages as unknown[]).filter(isChatTurn) : [],
          createdAt: typeof c.createdAt === 'string' ? c.createdAt : now(),
          updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : now(),
          ...(Array.isArray(c.tasks) ? { tasks: (c.tasks as unknown[]).filter(isTaskItem) } : {}),
        })),
      migrated: false,
    };
  }
  const legacy = raw.chatHistory;
  if (Array.isArray(legacy) && legacy.length) {
    const msgs = legacy.filter(isChatTurn);
    return {
      conversations: [{
        id: uid('c'),
        title: (msgs.find((m) => m.role === 'user')?.content || 'Imported chat').slice(0, 42),
        messages: msgs,
        createdAt: now(),
        updatedAt: now(),
      }],
      migrated: true,
    };
  }
  return { conversations: [], migrated: false };
}

async function persistConversations(conversations: ChatConversation[]): Promise<void> {
  try {
    const raw = await window.electronAPI.getSettings();
    const next: Record<string, unknown> = {
      ...raw,
      chatConversations: conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
        ...c,
        messages: c.messages.slice(-MAX_PERSISTED_MESSAGES),
      })),
    };
    if (raw.chatHistory !== undefined) next.chatHistory = undefined; // legacy dropped after migration
    await window.electronAPI.saveSettings(next);
  } catch { /* browser preview: in-memory only */ }
}

async function bumpUsage(tokens: number): Promise<void> {
  try {
    const raw = await window.electronAPI.getSettings();
    const usage = (raw.usage as { aiRuns?: number; tokensUsed?: number }) || {};
    await window.electronAPI.saveSettings({ ...raw, usage: { aiRuns: (usage.aiRuns || 0) + 1, tokensUsed: (usage.tokensUsed || 0) + tokens } });
  } catch { /* best-effort */ }
}

// Persist a healed model (Liara-style catalog rotation) so the next request
// uses the allowed id without another 400 round-trip.
async function persistHealedModel(healedFrom: string, allowed: string[] | undefined): Promise<void> {
  try {
    const raw = await window.electronAPI.getSettings();
    const providers = Array.isArray(raw.aiProviders) ? (raw.aiProviders as Array<Record<string, unknown>>) : [];
    let changed = false;
    for (const p of providers) {
      const models = Array.isArray(p.models) ? (p.models as Array<Record<string, unknown>>) : [];
      for (const m of models) {
        if (m.name === healedFrom && typeof allowed !== 'undefined' && allowed.length) {
          const bare = (s: string) => s.replace(/:online$/i, '');
          const match = allowed.find((a) => bare(a) === bare(healedFrom)) || allowed.find((a) => a.startsWith(String(healedFrom).split('/')[0] + '/')) || allowed[0];
          if (match) { m.name = match; m.enabled = true; changed = true; }
        }
      }
    }
    if (!changed) return;
    await window.electronAPI.saveSettings({ ...raw, aiProviders: providers });
  } catch { /* best-effort */ }
}

// ---- Store --------------------------------------------------------------------

export const useChatStore = create<ChatState>((set, get) => {
  // ask_user resolver (v1.10): the agent loop awaits this; the UI resolves it.
  let askResolver: ((answer: string) => void) | null = null;

  const patchRun = (s: ChatState, convId: string, patch: Partial<RunState>): ChatState => {
    const run = s.runs[convId];
    if (!run) return s;
    return { ...s, runs: { ...s.runs, [convId]: { ...run, ...patch } } };
  };

  const appendStep = (convId: string, step: StepItem) =>
    set((s) => (s.runs[convId]
      ? patchRun(s, convId, { steps: [...s.runs[convId].steps, step] })
      : s));

  const appendMessage = (convId: string, turn: ChatTurn) => {
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === convId ? { ...c, messages: [...c.messages, turn], updatedAt: now() } : c
      ),
    }));
  };

  const updateConversation = (convId: string, patch: Partial<ChatConversation>) => {
    set((s) => ({
      conversations: s.conversations.map((c) => (c.id === convId ? { ...c, ...patch, updatedAt: now() } : c)),
    }));
  };

  const removeRun = (convId: string) => {
    set((s) => {
      const runs = { ...s.runs };
      delete runs[convId];
      return { ...s, runs };
    });
  };

  const finishAssistantTurn = (convId: string, turn: Omit<ChatTurn, 'role' | 'at'>) => {
    appendMessage(convId, { role: 'assistant', at: now(), ...turn });
    removeRun(convId);
  };

  /** Veritas: attach the audit stamp to a finished assistant turn (truth switch ON). */
  const stampVeritas = (convId: string, summary: 'verified' | 'unverified' | 'contradicted', stamp: string) => {
    set((s) => ({
      conversations: s.conversations.map((c) => {
        if (c.id !== convId || !c.messages.length) return c;
        const messages = c.messages.slice();
        const last = messages.length - 1;
        if (messages[last].role !== 'assistant') return c;
        messages[last] = { ...messages[last], veritas: { summary, stamp } };
        return { ...c, messages };
      }),
    }));
  };

  const startRun = (convId: string, runId: string | null): void => {
    set((s) => ({
      runs: { ...s.runs, [convId]: { runId, liveText: '', steps: [], stopRequested: false } },
    }));
  };

  // ---- Agent-loop plumbing, shared by Chat and Task mode ---------------------
  // Extracted so the two paths cannot drift: both stream through the same run,
  // report the same steps, and honour the same stop switch.
  const onStepFor = (convId: string) => (step: ToolStep) =>
    appendStep(convId, {
      kind: 'tool',
      name: step.name || 'tool',
      args: step.args,
      summary: step.summary,
      ok: step.ok,
      detail: step.detail,
      at: step.at,
    });

  const onTextFor = (convId: string) => (live: string) =>
    set((s) => (s.runs[convId] ? patchRun(s, convId, { liveText: live }) : s));

  const streamOnce = async (
    convId: string,
    cfg: ProviderConfig,
    messages: ChatMessage[],
    onDelta: (text: string) => void,
  ): Promise<NonNullable<StreamEvent['result']>> => {
    const api = window.electronAPI;
    // The keyless built-in came with a list of equivalent free models: one silent
    // upstream must not turn into an empty answer.
    const { runId } = await api.aiChatStream(cfg, messages, {
      temperature: 0.6,
      maxTokens: 4096,
      ...(isBuiltinProvider(cfg) ? { fallbackModels: BUILTIN_FREE_MODELS } : {}),
    });
    set((s) => (s.runs[convId] ? patchRun(s, convId, { runId }) : s));
    return new Promise<NonNullable<StreamEvent['result']>>((resolve, reject) => {
      const off = api.onChatDelta((e: StreamEvent) => {
        if (e.runId !== runId) return;
        if (e.type === 'delta') onDelta(e.text || '');
        else if (e.type === 'status') appendStep(convId, { kind: 'status', text: e.text || '', at: now() });
        else if (e.type === 'error') { off(); reject(new Error(e.message || 'stream failed')); }
        else if (e.type === 'done') {
          off();
          if (e.result?.healedFrom) void persistHealedModel(e.result.healedFrom, e.result.allowedModels);
          resolve(e.result!);
        }
      });
    });
  };

  /**
   * Local-first resilience (v1.11). If — and ONLY if — the provider could not be
   * reached at all (refused/no route/reset/connect timeout), the very same turn
   * is retried once on the offline co-pilot: LM Studio on 127.0.0.1:1234, where
   * this machine hosts the fine-tuned revit-qwen3.5-9b. The switch is announced
   * in the process panel and the reply is labelled with the local model, so a
   * fallback can never look like the cloud provider answered. A real provider
   * answer (401/404/model_not_found/429) is NOT retried here — see
   * services/offlineCopilot for why. Chat and Task mode both stream through this.
   */
  const streamBridge = async (
    convId: string,
    cfg: ProviderConfig,
    messages: ChatMessage[],
    onDelta: (text: string) => void,
  ): Promise<NonNullable<StreamEvent['result']>> => {
    try {
      return await streamOnce(convId, cfg, messages, onDelta);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      let local: ProviderConfig | null = null;
      try {
        const raw = await window.electronAPI.getSettings();
        local = await offlineFallbackFor(reason, (raw as { localCopilot?: LocalCopilotSettings }).localCopilot);
      } catch { local = null; }
      if (!local) throw err;
      appendStep(convId, { kind: 'status', text: offlineSwitchNote(local, reason.slice(0, 140)), at: now() });
      return await streamOnce(convId, local, messages, onDelta);
    }
  };

  // Stop must be instant: race a slow NON-stream model call (decompose/plan)
  // against the run's stop switch. Without this, Stop during a plan call only
  // took effect when the provider answered or the 5-minute timeout fired —
  // the run looked stuck and unkillable.
  const raceStop = <T,>(cid: string, p: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      let settled = false;
      const iv = setInterval(() => {
        if (!settled && get().runs[cid]?.stopRequested) {
          settled = true;
          clearInterval(iv);
          reject(new Error('aborted'));
        }
      }, 200);
      const done = (fn: () => void) => { if (settled) return; settled = true; clearInterval(iv); fn(); };
      p.then((v) => done(() => resolve(v)), (e) => done(() => reject(e)));
    });

  const historyFor = (convId: string): ChatMessage[] =>
    (get().conversations.find((c) => c.id === convId)?.messages || [])
      .filter((m) => !m.error)
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));

  const workspaceContextFor = async (): Promise<string> => {
    try {
      const raw = await window.electronAPI.getSettings();
      const ws = (raw.workspace || {}) as { folders?: unknown; attachedFiles?: unknown };
      const folders = Array.isArray(ws.folders) ? ws.folders.filter((f): f is string => typeof f === 'string') : [];
      const files = Array.isArray(ws.attachedFiles) ? ws.attachedFiles.filter((f): f is string => typeof f === 'string') : [];
      return [
        folders.length ? 'GRANTED FOLDERS:\n' + folders.map((f) => '- ' + f).join('\n') : '',
        files.length ? 'ATTACHED FILES:\n' + files.map((f) => '- ' + f).join('\n') : '',
      ].filter(Boolean).join('\n\n');
    } catch { return ''; }
  };

  // ---- Autopilot: deterministic design pipeline surfaced as process steps ----
  // Runs ONLY when the autopilot power switch is ON (or no LLM is configured
  // at all — the engine is still better than nothing). Otherwise the LLM loop
  // drives and the engine is just one tool it may call. No more hard cap.
  const runAutopilot = async (convId: string, brief: string): Promise<boolean> => {
    const perms = await loadPermissions();
    if (!perms.autopilot) return false; // LLM loop drives; engine stays a tool
    appendStep(convId, { kind: 'phase', label: 'Design intent detected → deterministic engine', at: now() });
    const design = await runDesignAgent(brief);
    if (!design) return false; // engine unavailable → honest LLM fallback
    const verdict = designVerdict(design);
    appendStep(convId, { kind: 'tool', name: 'design_preview', summary: verdict, ok: true, at: now() });
    appendStep(convId, { kind: 'phase', label: 'Concept ready — ask to execute in Revit or refine', at: now() });
    // Compact reply (v1.3): the full data lives in the design card below the
    // message — the text itself stays 4 short lines.
    const s = design.result.concept.summary;
    const body = [
      'طرح آماده است — جزئیات کامل در کارت زیر 👇',
      verdict,
      s?.totals ? `خالص ${s.totals.net} / ناخالص ${s.totals.gross} م² · بازده ${s.totals.efficiency}٪ · ${s.totals.rooms} فضا` : '',
      `پلن Revit: ${design.result.plan.meta.totalSteps} مرحله — برای ساخت بنویس «در Revit اجرا کن».`,
    ].filter(Boolean).join('\n');
    finishAssistantTurn(convId, {
      content: body,
      design,
      model: 'daedalus-engine',
      steps: get().runs[convId]?.steps,
    });
    return true;
  };

  return {
    conversations: [],
    activeId: '',
    runs: {},
    pendingByConv: {},
    agentQuestion: null,
    error: null,
    hydrated: false,

    hydrate: async () => {
      if (get().hydrated) return;
      let conversations: ChatConversation[] = [];
      try {
        const raw = await window.electronAPI.getSettings();
        const mig = migrateConversations(raw);
        conversations = mig.conversations;
        if (mig.migrated) void persistConversations(conversations);
        const savedMode = (raw as { taskMode?: unknown }).taskMode;
        if (savedMode === 'plan' || savedMode === 'build' || savedMode === 'plan+build' || savedMode === null) {
          set({ taskMode: savedMode as TaskMode | null });
        }
      } catch { /* in-memory */ }
      if (!conversations.length) conversations = [emptyConversation()];
      set({ conversations, activeId: conversations[0].id, hydrated: true });
    },

    newConversation: () => {
      const conv = emptyConversation();
      set((s) => ({ conversations: [conv, ...s.conversations].slice(0, MAX_CONVERSATIONS), activeId: conv.id }));
      void persistConversations(get().conversations);
      return conv.id;
    },

    selectConversation: (id) => set({ activeId: id }),

    taskMode: null,

    setTaskMode: (mode) => {
      set({ taskMode: mode });
      void (async () => {
        try {
          const raw = await window.electronAPI.getSettings();
          await window.electronAPI.saveSettings({ ...raw, taskMode: mode });
        } catch { /* browser preview: session-only */ }
      })();
    },

    renameConversation: (id, title) => {
      updateConversation(id, { title: title.trim() || 'Untitled' });
      void persistConversations(get().conversations);
    },

    deleteConversation: (id) => {
      set((s) => {
        let conversations = s.conversations.filter((c) => c.id !== id);
        if (!conversations.length) conversations = [emptyConversation()];
        const activeId = s.activeId === id ? conversations[0].id : s.activeId;
        const runs = { ...s.runs };
        if (runs[id]) {
          const rid = runs[id].runId;
          if (rid && typeof window !== 'undefined' && window.electronAPI?.aiChatAbort) void window.electronAPI.aiChatAbort(rid);
          delete runs[id];
        }
        return { conversations, activeId, runs };
      });
      void persistConversations(get().conversations);
    },

    clearActive: () => {
      const { activeId } = get();
      // Clear means clear: messages AND the run's task panel. Leaving the old
      // task list made a fresh chat still show the previous run's failures.
      updateConversation(activeId, { messages: [], tasks: [] });
      void persistConversations(get().conversations);
    },

    // ---- Message queue (v1.10): typing while busy queues instead of dropping ----
    queueMessage: (text, images, asTask) => {
      const t = String(text || '').trim();
      if (!t && !(images || []).length) return;
      const convId = get().activeId;
      if (!convId) return;
      set((s) => ({ pendingByConv: { ...s.pendingByConv, [convId]: [...(s.pendingByConv[convId] || []), { text: t, ...(images ? { images } : {}), asTask: !!asTask }] } }));
    },

    answerAgentQuestion: (convId, answer) => {
      const q = get().agentQuestion;
      if (!q || q.convId !== convId) return;
      set({ agentQuestion: null });
      // Resolve the awaiting loop — the answer reaches the model as the
      // ask_user tool result; no duplicate user message is sent.
      const r = askResolver;
      askResolver = null;
      r?.(answer);
    },

    dismissAgentQuestion: () => {
      set({ agentQuestion: null });
      // Never leave the loop hanging on a dismissed card: an explicit
      // no-answer the model must state its assumption about.
      const r = askResolver;
      askResolver = null;
      r?.('(بدون پاسخ — فرضِ محتمل‌تر را بگو و ادامه بده)');
    },

    drainPending: (convId) => {
      const queue = get().pendingByConv[convId] || [];
      if (!queue.length || get().runs[convId]) return false;
      const [next, ...rest] = queue;
      set((s) => ({ pendingByConv: { ...s.pendingByConv, [convId]: rest } }));
      void (next.asTask ? get().sendTask(next.text) : get().send(next.text, undefined, next.images));
      return true;
    },

    stopRun: async (conversationId) => {
      const id = conversationId || get().activeId;
      const run = get().runs[id];
      if (!run) return;
      set((s) => patchRun(s, id, { stopRequested: true }));
      if (run.runId && typeof window !== 'undefined' && window.electronAPI?.aiChatAbort) {
        try { await window.electronAPI.aiChatAbort(run.runId); } catch { /* already gone */ }
      }
    },

    send: async (text, context, images) => {
      const trimmed = text.trim();
      const attached = (images || []).filter((d) => typeof d === 'string' && d.startsWith('data:image/'));
      if (!trimmed && !attached.length) return;
      let convId = get().activeId;
      if (!convId || !get().conversations.some((c) => c.id === convId)) convId = get().newConversation();
      const conv = get().conversations.find((c) => c.id === convId);
      if (!conv) return;
      // One run per conversation, but a message typed meanwhile is QUEUED and
      // auto-sent when the run finishes — never silently dropped (v1.10).
      if (get().runs[convId]) { get().queueMessage(trimmed, attached, false); return; }

      set({ error: null });

      // ---- Slash commands: local, instant ----
      if (trimmed.startsWith('/')) {
        appendMessage(convId, { role: 'user', content: trimmed, at: now(), ...(attached.length ? { images: attached } : {}) });
        startRun(convId, null);
        try {
          const reply = await executeCommand(trimmed);
          finishAssistantTurn(convId, {
            content: reply !== null ? reply : `Unknown command **${trimmed.split(/\s+/)[0]}**. Try **/help**.`,
            model: 'slash',
            error: reply === null,
          });
        } catch (err) {
          finishAssistantTurn(convId, {
            content: 'Command failed: ' + (err instanceof Error ? err.message : 'unknown'),
            model: 'slash',
            error: true,
          });
        }
        void persistConversations(get().conversations);
        return;
      }

      // ---- Design intent → deterministic engine when autopilot allows it ----
      if (detectDesignIntent(trimmed)) {
        appendMessage(convId, { role: 'user', content: trimmed, at: now(), ...(attached.length ? { images: attached } : {}) });
        startRun(convId, null);
        const handled = await runAutopilot(convId, trimmed);
        if (handled) {
          void persistConversations(get().conversations);
          return;
        }
        removeRun(convId); // autopilot OFF or engine unavailable → the LLM loop drives
      } else {
        appendMessage(convId, { role: 'user', content: trimmed, at: now(), ...(attached.length ? { images: attached } : {}) });
      }

      // Auto-title new conversations from the first user message.
      if (conv.messages.length === 0 && conv.title === 'New chat') {
        updateConversation(convId, { title: trimmed.slice(0, 42) });
      }

      // ---- Provider resolution ----
      // Configured provider, or the keyless Kilo free tier — never null, so the
      // chat has a real model even before the user adds a key.
      const provider = await (async (): Promise<ProviderConfig> => {
        try {
          const settings = await window.electronAPI.getSettings();
          return resolveProvider(settings as never);
        } catch { return BUILTIN_FREE_PROVIDER; }
      })();

      startRun(convId, null);
      try {
        // History EXCLUDES the just-appended user turn — runAgentLoop appends it.
        const history: ChatMessage[] = historyFor(convId).slice(0, -1);
        // Workspace context: granted folders + attached files (the agent's fs
        // tools are sandboxed to exactly these roots in the main process).
        const workspaceContext = await workspaceContextFor();

        const finalPrompt = await buildSystemPrompt(workspaceContext || context);
        const systemTokens = estimateTokens(finalPrompt);
        const messageTokens = estimateTokens(trimmed);
        // v1.4 cognition: budget + dedupe + cache live in services/tokenEngine
        // (PromptCompiler) — the final message list is fitted within budget.
        const { messages: trimmedMessages, dropped, tokens: estimatedTokens, cacheHit } = contextEngine(
          { limit: 114_688, reserve: 4_096, maxMessages: 80, maxToolBytes: 24_000 },
          compilePrompt(history, finalPrompt, workspaceContext).messages,
          systemTokens + messageTokens,
          new ContextCache(),
          convId,
          undefined
        );

        const onStep = onStepFor(convId);
        const onText = onTextFor(convId);

        setFullHistoryProvider(() =>
          (get().conversations.find((c) => c.id === convId)?.messages || []).map((m) => ({
            role: m.role,
            content: m.content,
            ...(m.steps ? { steps: m.steps.filter((s): s is Extract<StepItem, { kind: 'tool' }> => s.kind === 'tool').map((s) => ({ name: s.name, summary: s.summary, ok: s.ok })) } : {}),
          })),
        );
        const result = await runAgentLoop(
          trimmed,
          history,
          finalPrompt,
          {
            provider,
            streamChat: (cfg, messages, onDelta) => streamBridge(convId, cfg, messages, onDelta),
            ...(attached.length
              ? { userContent: [{ type: 'text' as const, text: trimmed }, ...attached.map((url) => ({ type: 'image_url' as const, image_url: { url } }))] }
              : {}),
          },
          {
            onStep, onText,
            shouldStop: () => get().runs[convId]?.stopRequested === true,
            // v1.10 ask_user: park the question on the store; resolve on click.
            onAskUser: (q) => new Promise<string>((resolve) => {
              askResolver = resolve;
              set({ agentQuestion: { question: q.question, options: q.options, convId } });
            }),
          }
        );

        void dropped; void cacheHit; void systemTokens; void messageTokens; void estimatedTokens;
        traceContext(convId, 'promptCompiled', { messagesCount: trimmedMessages.length, dropped, cacheHit });
        traceToken(convId, 'completion', result.tokensUsed ?? 0);

        finishAssistantTurn(convId, {
          content: result.content,
          model: result.model,
          tokens: result.tokensUsed,
          latency: result.latency,
          steps: result.steps.map((s) => ({
            kind: 'tool' as const,
            name: s.name || 'tool',
            args: s.args,
            summary: s.summary,
            ok: s.ok,
            detail: s.detail,
            at: s.at,
          })),
          ...(result.design ? { design: { prompt: trimmed, seed: result.design.seed, result: result.design } } : {}),
          ...(result.image ? { image: result.image } : {}),
        });
        // Veritas (v1.9): when the truth switch is ON, audit the finished turn
        // against its own tool trace and stamp the message with the verdict.
        try {
          const perms = await loadPermissions();
          if (perms.truth) {
            const report = auditTurn(
              result.content,
              result.steps.map((s) => ({ tool: s.name || 'tool', ok: !!s.ok, summary: s.summary }))
            );
            if (report.checks.length) stampVeritas(convId, report.summary, report.stamp);
          }
        } catch { /* audit is additive; never fails the turn */ }
        void bumpUsage(result.tokensUsed);
        void persistConversations(get().conversations);
      } catch (err) {
        askResolver?.('(بدون پاسخ — اجرا پایان یافت)');
        askResolver = null;
        set({ agentQuestion: null });
        const message = err instanceof Error ? err.message : 'Chat failed';
        if (/aborted|stop/i.test(message)) {
          finishAssistantTurn(convId, { content: get().runs[convId]?.liveText || '(stopped)', model: provider.model });
        } else {
          finishAssistantTurn(convId, { content: message, model: provider.model, error: true });
        }
      }
    },

    // ---- Task mode: the agent defines the work, then does it --------------
    // Plan = plans only (no tool runs), Build = executes with the real tool loop,
    // Plan+Build = both in one pass. Every transition is pushed into the process
    // panel, and a task that cannot run is marked blocked/failed with the reason —
    // never "done".
    sendTask: async (brief) => {
      const trimmed = brief.trim();
      if (!trimmed) return;
      // Task mode takes a brief, not pictures: the composer sends text here.
      let convId = get().activeId;
      if (!convId || !get().conversations.some((c) => c.id === convId)) convId = get().newConversation();
      if (get().runs[convId]) { get().queueMessage(trimmed, undefined, true); return; } // queued as a task
      const mode: TaskMode = get().taskMode || DEFAULT_TASK_MODE;
      set({ error: null });
      appendMessage(convId, { role: 'user', content: trimmed, at: now() });
      const conv = get().conversations.find((c) => c.id === convId);
      if (conv && conv.messages.length === 1 && conv.title === 'New chat') {
        updateConversation(convId, { title: 'تسک · ' + trimmed.slice(0, 36) });
      }
      startRun(convId, null);

      const api = window.electronAPI;
      const provider = await (async (): Promise<ProviderConfig> => {
        try { return resolveProvider((await api.getSettings()) as never); }
        catch { return BUILTIN_FREE_PROVIDER; }
      })();

      const setTasks = (tasks: TaskItem[]) => updateConversation(convId, { tasks });
      const patchTask = (id: string, patch: Partial<TaskItem>) =>
        set((s) => ({
          conversations: s.conversations.map((c) => c.id === convId
            ? { ...c, tasks: (c.tasks || []).map((t) => (t.id === id ? { ...t, ...patch } : t)) }
            : c),
        }));
      const say = (text: string, kind: 'phase' | 'status' = 'status') => appendStep(convId,
        kind === 'phase' ? { kind: 'phase', label: text, at: now() } : { kind: 'status', text, at: now() });

      try {
        // 1 — the agent defines its own tasks
        say(`حالت تسک · ${modeLabel(mode)} — شکستن بریف به تسکها`, 'phase');
        let tasks: TaskItem[] = [];
        let decomposed = false;
        if (api?.aiChat) {
          try {
            const res = await raceStop(convId, api.aiChat(provider, [{ role: 'user', content: decomposePrompt(trimmed) }], { temperature: 0.2, maxTokens: 900 }));
            const parsed = parseTasks(res.content || '', trimmed);
            tasks = parsed.tasks;
            decomposed = parsed.parsed;
          } catch (err) {
            if (get().runs[convId]?.stopRequested) {
              finishAssistantTurn(convId, { content: 'متوقف شد — اجرا قبل از شروع تسکها لغو شد.', model: provider.model });
              void persistConversations(get().conversations);
              return;
            }
            say('تعریف تسک با مدل ممکن نشد (' + (err instanceof Error ? err.message : 'unknown') + ') — بریف بهصورت یک تسک اجرا میشود');
          }
        }
        if (!tasks.length) tasks = singleTask(trimmed);
        setTasks(tasks);
        say(decomposed ? `${tasks.length} تسک تعریف شد` : '۱ تسک (خود بریف) — تفکیک با مدل انجام نشد');

        // 2 — run them
        const systemPrompt = await buildSystemPrompt(await workspaceContextFor());
        let lastDesign: LoopDesign;
        let lastImage: GeneratedImageTurn | undefined;
        let modelSuggestions: string[] = [];
        for (const task of tasks) {
          if (get().runs[convId]?.stopRequested) { patchTask(task.id, { status: 'failed', note: 'متوقف شد' }); break; }
          let result: string | undefined;
          let note: string | undefined;
          let status: TaskItem['status'] = 'done';
          let steps = 0;
          for (const phase of phasesFor(mode)) {
            patchTask(task.id, { status: phase === 'plan' ? 'planning' : 'building' });
            say(`${phase === 'plan' ? 'پلن' : 'بیلد'} · ${task.title}`, 'phase');
            if (!api?.aiChat) { status = 'blocked'; note = 'حالت تسک به bridge دسکتاپ نیاز دارد'; break; }
            if (phase === 'plan') {
              try {
                const res = await raceStop(convId, api.aiChat(provider, [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: taskDirective('plan', task, trimmed) },
                ], { temperature: 0.3, maxTokens: 1400 }));
                const plan = (res.content || '').trim();
                patchTask(task.id, { plan });
                say(`پلن آماده · ${plan.split('\n').filter(Boolean).length} خط`);
              } catch (err) {
                const stopped = get().runs[convId]?.stopRequested === true;
                status = 'failed';
                note = stopped ? 'متوقف شد' : 'پلن شکست خورد: ' + (err instanceof Error ? err.message : 'unknown');
                break;
              }
              continue;
            }
            const before = get().runs[convId]?.steps.length || 0;
            try {
              const loop = await runAgentLoop(
                taskDirective('build', task, trimmed),
                historyFor(convId).slice(0, -1),
                systemPrompt,
                { provider, streamChat: (cfg, messages, onDelta) => streamBridge(convId, cfg, messages, onDelta) },
                {
                  onStep: onStepFor(convId), onText: onTextFor(convId),
                  shouldStop: () => get().runs[convId]?.stopRequested === true,
                  onAskUser: (q) => new Promise<string>((resolve) => {
                    askResolver = resolve;
                    set({ agentQuestion: { question: q.question, options: q.options, convId } });
                  }),
                },
              );
              const cleaned = parseSuggestions(loop.content || '');
              result = cleaned.body;
              if (cleaned.suggestions.length >= 2) modelSuggestions = cleaned.suggestions;
              if (loop.design) lastDesign = loop.design;
              if (loop.image) lastImage = loop.image;
              steps = Math.max(0, (get().runs[convId]?.steps.length || 0) - before);
              say(`${task.title} اجرا شد · ${steps} گام ابزار`);
            } catch (err) {
              const message = err instanceof Error ? err.message : 'unknown';
              const blocked = /Permission OFF|power switch/i.test(message);
              const stopped = get().runs[convId]?.stopRequested === true || /aborted|stop/i.test(message);
              status = blocked ? 'blocked' : 'failed';
              note = blocked ? 'مجوز خاموش است — ' + message : stopped ? 'متوقف شد' : 'بیلد شکست خورد: ' + message;
              break;
            }
          }
          patchTask(task.id, { status, ...(result ? { result } : {}), ...(note ? { note } : {}), steps });
          // Supervisor board (v1.12): honesty/evidence/scope review the FINISHED
          // task; the verdict is written back onto the task so the report and
          // Tasks register read the same truth (a flag says HOW it was flagged).
          try {
            const reviewed = { ...get().conversations.find((c) => c.id === convId)?.tasks?.find((x) => x.id === task.id), ...{ status, ...(result ? { result } : {}), ...(note ? { note } : {}), steps } } as TaskItem;
            patchTask(task.id, { supervision: superviseTask(reviewed) });
          } catch { /* supervision is additive; never fails the task */ }
        }

        // 3 — close with a report and 2–4 next steps
        const finalTasks = get().conversations.find((c) => c.id === convId)?.tasks || tasks;
        const suggestions = modelSuggestions.length >= 2
          ? modelSuggestions
          : fallbackSuggestions(finalTasks, { designed: !!lastDesign });
        finishAssistantTurn(convId, {
          content: taskReport(finalTasks, mode),
          model: provider.model,
          steps: get().runs[convId]?.steps,
          suggestions,
          ...(lastDesign ? { design: { prompt: trimmed, seed: lastDesign.seed, result: lastDesign } } : {}),
          ...(lastImage ? { image: lastImage } : {}),
        });
        void persistConversations(get().conversations);
      } catch (err) {
        askResolver?.('(بدون پاسخ — اجرا پایان یافت)');
        askResolver = null;
        set({ agentQuestion: null });
        finishAssistantTurn(convId, {
          content: 'حالت تسک شکست خورد: ' + (err instanceof Error ? err.message : 'unknown'),
          model: provider.model,
          error: true,
        });
      }
    },
  };
});
