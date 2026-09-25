// agentLoop — the chat-side tool-execution loop.
// The model decides to use a tool by emitting a fenced block:
//   ```tool
//   {"name": "design_preview", "args": {"prompt": "..."}}
//   ```
// The loop parses it, executes it against whitelisted backends (MCP servers,
// export, memories, skills), appends the result as a tool-role message, and
// asks the model to continue. Max 6 iterations; every step is streamed to the
// live process panel. Honest failures: tool errors become tool messages the
// model can react to — never masked, never faked.
'use strict';
import type { ChatMessage, ChatResult, ProviderConfig } from '../types/electron';
import { identityBlock } from './agentIdentity';
import type { DesignResult } from '../components/agent/PromptRevitTool';
import { addMemory, loadMemories, injectMemories, type MemoryItem } from './memories';
import { addLearning, loadLearnings, injectLearnings, type LearningItem } from './learnings';
import { parseAssistantTurn, stripToolBlocks } from './toolProtocol';
import { parseAgentQuestion, ASK_USER_GUIDANCE } from './taskRunner';
import { loadPermissions, denialMessage, type PermissionKey } from './permissions';
import { veritasPromptBlock } from './cognition/veritas';
// v1.4 cognition subsystems (18 modules — see services/cognition/index.ts)
import { dbOp, newMeter, meterCall, flushRun, routeTurn, classifyRisk, requiresHuman, traceRoute, traceDecision, resetWorking, noteFact, learnFromFeedback, computeSelfState, selfStateBlock, recordToolUse } from './cognition/wire';
import { reflect, type RunExperience } from './cognition/experienceLearning';
import { contentHash } from './cognition/dedupe';

export { parseAssistantTurn, stripToolBlocks } from './toolProtocol';

export interface ToolStep {
  kind: 'tool' | 'status';
  name?: string;
  args?: unknown;
  summary?: string; // short line for the process panel
  ok?: boolean;
  detail?: string; // truncated raw result for the panel's expandable view
  at: string;
}

export interface AgentLoopResult {
  content: string; // final answer with tool blocks stripped
  steps: ToolStep[];
  model: string;
  tokensUsed: number;
  latency: number;
  design?: DesignResult & { seed: number };
  image?: GeneratedImageTurn;
}

const MAX_ITERATIONS = 8;
const DETAIL_MAX = 1200;
const RAW_DETAIL_MAX = 60000;

// Raw-thinking aware detail cap: when the rawThinking switch is ON the panel
// keeps the full payload (bounded, not infinite); otherwise it truncates.
async function detailCap(): Promise<number> {
  try {
    const perms = await loadPermissions();
    return perms.rawThinking ? RAW_DETAIL_MAX : DETAIL_MAX;
  } catch {
    return DETAIL_MAX;
  }
}

/** Gate helper: throws an error that names the exact switch to flip. */
async function requirePermission(key: PermissionKey): Promise<void> {
  const perms = await loadPermissions();
  if (!perms[key]) throw new Error(denialMessage(key));
}

export function desktopApi() {
  return typeof window !== 'undefined' && window.electronAPI && window.electronAPI.bridgeAvailable !== false
    ? window.electronAPI
    : null;
}

// The tool table is module-level, but image generation must call the provider the
// run is actually using. runAgentLoop publishes it here before any tool runs
// (same pattern as setFullHistoryProvider).
let activeProvider: ProviderConfig | null = null;

/**
 * ask_user channel (v1.10): runAgentLoop publishes the current conversation's
 * resolver here before each turn, and clears it afterwards (same publish/clear
 * pattern as activeProvider). The tool throws honestly when it is null.
 */
let askUserSink: ((q: { question: string; options: string[] }) => Promise<string>) | null = null;

/** Process-panel publisher for tools defined outside runAgentLoop's closure. */
let panelPush: ((s: ToolStep) => void) | null = null;

/** A real generated image, attached to the turn that produced it. */
export interface GeneratedImageTurn {
  dataUrl: string;
  model: string;
  /** Decoded byte length — proof that pixels came back, not a promise. */
  bytes: number;
  prompt: string;
  /** Where the PNG was written, when an output folder is configured. */
  savedPath?: string;
}

/** Sortable, path-safe filename for a render: render-YYYYMMDD-HHMM-<slug>-<model>.png */
function imageFileName(prompt: string, model: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const slug = prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 4).join('-');
  const tail = (model.split('/').pop() || 'image').replace(/[^a-z0-9.-]/gi, '') || 'image';
  return `render-${stamp}-${slug ? slug + '-' : ''}${tail}.png`;
}

// ---- Tool catalog (whitelist — only these execute) ---------------------------

export interface ToolRunOutput {
  summary: string;
  detail?: string;
  design?: DesignResult & { seed: number };
  image?: GeneratedImageTurn;
}

export interface ToolDef {
  name: string;
  description: string;
  argsHint: string;
  run: (args: Record<string, unknown>) => Promise<ToolRunOutput>;
}

function str(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

function num(args: Record<string, unknown>, key: string): number | undefined {
  const v = args[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

async function callMCPOrThrow(server: string, tool: string, args: unknown): Promise<string> {
  const api = desktopApi();
  if (!api) throw new Error('Desktop runtime unavailable (browser preview) — tool cannot run.');
  const res = await api.callMCP(server, tool, args);
  if (!res?.ok && String(res?.text || '').startsWith('ERROR')) throw new Error(String(res.text).slice(0, DETAIL_MAX));
  return res?.text || '';
}

export const TOOLS: ToolDef[] = [
  {
    name: 'design_preview',
    description: 'Run the deterministic DAEDALUS design engine on an architectural brief (Persian or English). Returns a scored concept, per-floor rooms, and a Revit execution plan — without touching Revit. Use for any "design a …" request.',
    argsHint: '{"prompt": "<brief>", "seed": <optional number>, "architect": "<optional laureate id/alias>"}',
    run: async (args) => {
      const prompt = str(args, 'prompt');
      if (!prompt.trim()) throw new Error('design_preview requires a "prompt" argument (the architectural brief).');
      const seed = num(args, 'seed');
      const text = await callMCPOrThrow('revit-design-mcp', 'preview_design', {
        prompt,
        ...(seed != null ? { seed } : {}),
        ...(str(args, 'architect') ? { architect: str(args, 'architect') } : {}),
      });
      const parsed = JSON.parse(text) as DesignResult;
      if (!parsed?.concept) throw new Error('Design engine returned an unexpected shape.');
      const c = parsed.concept;
      const scores = c.critique?.scores;
      const summary =
        `Design engine OK — ${c.variantName?.fa || c.variant} / ${c.facade?.fa || c.facade?.key}` +
        `, plate ${c.envelopeM?.w}×${c.envelopeM?.d}m, ${c.floorsCount} floors` +
        (scores ? `, score ${scores.overall}/100` : '');
      // Token diet: the full JSON (with executableSteps) stays out of the LLM
      // context — the model gets the summary; the UI renders the full card.
      const { executableSteps, ...slim } = parsed as typeof parsed & { executableSteps?: unknown };
      void executableSteps;
      return { summary, detail: text.slice(0, DETAIL_MAX), design: { ...(slim as DesignResult & { seed?: number }), seed: (parsed.concept as { seed?: number }).seed ?? seed ?? 7 } };
    },
  },
  {
    name: 'mcp_tool',
    description: 'Call ANY tool on ANY enabled MCP server in one shot. The MCP Mesh screen lists the live fleet and every tool name (revit-design-mcp, revit-mcp, architecture-mcp, ml-systems-mcp, 3d-gen-mcp, scale-aware-mcp, ue-bridge-mcp, daedalus-bim-studio, plus servers the user added). Chain multiple mcp_tool calls to combine servers, or use mcp_chain to pass one step\u2019s output into the next automatically.',
    argsHint: '{"server": "<server id>", "tool": "<exact tool name>", "args": {…}}',
    run: async (args) => {
      await requirePermission('mcpServers');
      const server = str(args, 'server');
      const tool = str(args, 'tool');
      if (!server.trim() || !tool.trim()) throw new Error('mcp_tool requires "server" and "tool".');
      const catalog = await desktopApi()!.mcpAllTools().catch(() => [] as Array<{ server: string; name: string }>);
      if (catalog.length && !catalog.some((t) => t.server === server && t.name === tool)) {
        const known = catalog.map((t) => t.server + '.' + t.name).slice(0, 40).join(', ');
        throw new Error(`Unknown MCP tool "${server}.${tool}". Known: ${known}`);
      }
      const toolArgs = (args.args && typeof args.args === 'object' ? args.args : {}) as Record<string, unknown>;
      const text = await callMCPOrThrow(server, tool, toolArgs);
      return { summary: `${server}.${tool} completed`, detail: text.slice(0, await detailCap()) };
    },
  },
  {
    name: 'mcp_chain',
    description: 'Run ONE ordered chain of steps across several MCP servers, feeding each result into the next step. Bind earlier output with {{prev.text}} or {{prev.json.<path>}}, or any step with {{steps[0].text}} / {{steps[0].json.<path>}}. A failing step stops the chain and reports that server\u2019s own error — never a partial success. Use for real cross-server work, e.g. design_from_prompt → create_levels → analyze_model_statistics.',
    argsHint: '{"steps": [{"server": "revit-design-mcp", "tool": "preview_design", "args": {"prompt": "<brief>"}, "extract": "json"}, {"server": "revit-mcp", "tool": "analyze_model_statistics", "args": {"note": "{{prev.text}}"}}]}',
    run: async (args) => {
      await requirePermission('mcpServers');
      const api = desktopApi();
      if (!api?.mcpChain) throw new Error('MCP chain bridge unavailable in this runtime.');
      const raw = args.steps;
      if (!Array.isArray(raw) || !raw.length) throw new Error('mcp_chain requires a non-empty "steps" array.');
      const report = await api.mcpChain(raw as never);
      const okCount = report.steps.filter((s) => s.ok).length;
      const summary = report.ok
        ? `Chain OK — ${report.steps.length} step(s) in ${report.ms}ms: ` + report.steps.map((s) => s.server + '.' + s.tool + ' (' + s.ms + 'ms)').join(' → ')
        : `Chain stopped at step ${report.steps.length} (${okCount} ok) — ${report.error || 'unknown error'}`;
      const detail = report.steps.map((s) =>
        `[${s.ok ? 'ok' : 'fail'}] ${s.server}.${s.tool} · ${s.ms}ms\n` + (s.error ? 'error: ' + s.error : s.text.slice(0, 1200)),
      ).join('\n\n').slice(0, await detailCap());
      return { summary, detail };
    },
  },
  {
    name: 'agent_learn',
    description: 'Record a durable lesson you just learned (a user correction, a preference, a standard that mattered). It is injected into ALL future conversations. One self-contained sentence per call.',
    argsHint: '{"text": "<one sentence lesson>"}',
    run: async (args) => {
      const text = str(args, 'text');
      if (!text.trim()) throw new Error('agent_learn requires "text".');
      const list = await addLearning(text, 'agent');
      return { summary: `Lesson saved (${list.length} total): “${text.slice(0, 80)}”` };
    },
  },
  {
    name: 'list_learnings',
    description: 'Read the lessons accumulated from past conversations.',
    argsHint: '{}',
    run: async () => {
      const list = await loadLearnings();
      return { summary: list.length ? `${list.length} lessons learned` : 'No lessons recorded yet.', detail: list.map((m) => '- ' + m.text).join('\n').slice(0, DETAIL_MAX) };
    },
  },
  {
    name: 'design_execute',
    description: 'Design from a brief AND execute the full command plan against the live Revit bridge (WS 8083, Revit must be running with the MCP plugin). Use only when the user wants the model actually built in Revit.',
    argsHint: '{"prompt": "<brief>", "seed": <optional number>, "stopAfterStep": <optional number>}',
    run: async (args) => {
      const prompt = str(args, 'prompt');
      if (!prompt.trim()) throw new Error('design_execute requires a "prompt" argument (the architectural brief).');
      const seed = num(args, 'seed');
      const stop = num(args, 'stopAfterStep');
      const text = await callMCPOrThrow('revit-design-mcp', 'execute_in_revit', {
        prompt,
        ...(seed != null ? { seed } : {}),
        ...(stop != null ? { stopAfterStep: stop } : {}),
      });
      // The executor returns a human-readable progress log; summarize honestly.
      const lines = text.split('\n').filter((l) => l.trim());
      const okLine = lines.filter((l) => /ok|done|success|✓|created/i.test(l)).length;
      const summary = `Revit execution attempted — ${lines.length} log lines, ${okLine} success-ish lines. First: ${lines[0] || '(empty)'}`;
      return { summary, detail: text.slice(0, DETAIL_MAX) };
    },
  },
  {
    name: 'list_architects',
    description: 'List the Pritzker-laureate design-DNA library usable with design_preview (facade system, massing bias, FA/EN aliases).',
    argsHint: '{}',
    run: async () => {
      const text = await callMCPOrThrow('revit-design-mcp', 'list_architects', {});
      return { summary: 'Design-DNA library fetched', detail: text.slice(0, DETAIL_MAX) };
    },
  },
  {
    name: 'revit_tool',
    description: 'Call any raw Revit MCP tool by exact name (create_grid, create_level, create_room, create_dimensions, analyze_model_statistics, get_current_view_info, …). Only works while Revit 2026 with the MCP plugin is running; errors are real and reported as-is.',
    argsHint: '{"tool": "<exact tool name>", "args": {…}}',
    run: async (args) => {
      await requirePermission('revit');
      const tool = str(args, 'tool');
      if (!tool.trim()) throw new Error('revit_tool requires a "tool" argument (exact Revit MCP tool name).');
      const toolArgs = (args.args && typeof args.args === 'object' ? args.args : {}) as Record<string, unknown>;
      const text = await callMCPOrThrow('revit-mcp', tool, toolArgs);
      return { summary: `revit-mcp.${tool} completed`, detail: text.slice(0, DETAIL_MAX) };
    },
  },
  {
    name: 'export_report',
    description: 'Save a report file next to the app deliverables via a native save dialog (markdown, json or plain text). The user sees and chooses the location.',
    argsHint: '{"filename": "report.md", "content": "<full file content>", "kind": "markdown|json|text"}',
    run: async (args) => {
      const api = desktopApi();
      if (!api) throw new Error('Desktop runtime unavailable — export needs the desktop app.');
      const content = str(args, 'content');
      if (!content.trim()) throw new Error('export_report requires non-empty "content".');
      const kindRaw = str(args, 'kind');
      const kind = kindRaw === 'json' || kindRaw === 'text' ? kindRaw : 'markdown';
      const filename = str(args, 'filename') || 'daedalus-report.md';
      const res = await api.exportSave({ defaultFilename: filename, content, kind });
      if (!res?.saved) return { summary: res && 'canceled' in res ? 'Export canceled by user.' : 'Export failed.', detail: res?.error || '' };
      return { summary: 'Report saved to ' + (res.path || filename), detail: res.path };
    },
  },
  // ---- Image generation (images switch) ---------------------------------------
  {
    name: 'image_generate',
    description: 'Generate an architectural image — concept render, axonometric, facade study, mood board, site diagram — with the provider\u2019s image models (Nano Banana Pro = google/gemini-3-pro-image-preview, plus google/gemini-3.1-flash-image, google/gemini-2.5-flash-image, openai/gpt-5-image and the rest of the catalog). Optional reference images condition the result. It succeeds ONLY when real image bytes come back; on refusal it fails with the provider\u2019s exact message (a signed-out gateway answers PAID_MODEL_AUTH_REQUIRED).',
    argsHint: '{"prompt": "<what to depict>", "model": "<optional image model id>", "refs": ["<optional data: URLs>"], "aspect": "1:1|3:2|16:9|9:16"}',
    run: async (args) => {
      await requirePermission('images');
      const api = desktopApi();
      if (!api?.aiImage) throw new Error('Desktop runtime unavailable — image generation needs the desktop app.');
      if (!activeProvider) throw new Error('No provider is attached to this run — configure one in Settings → Providers.');
      const prompt = str(args, 'prompt');
      if (!prompt.trim()) throw new Error('image_generate requires a "prompt" argument (what the image should show).');
      const model = str(args, 'model');
      const aspect = str(args, 'aspect');
      const refs = (Array.isArray(args.refs) ? args.refs : [])
        .filter((r): r is string => typeof r === 'string' && r.startsWith('data:image/'));

      const res = await api.aiImage(activeProvider, {
        prompt,
        ...(model ? { model } : {}),
        ...(aspect ? { aspect } : {}),
        ...(refs.length ? { refs } : {}),
      });
      if (!res?.ok || !res.dataUrl) {
        const why = res?.error || 'the provider returned no image';
        throw new Error('Image not generated — ' + why + (res?.needsAuth ? ' (image models need a signed-in provider key: Settings → Providers)' : ''));
      }

      // Write the bytes while we hold them: renders/ when an output folder is set,
      // otherwise the user picks the location. The path is reported either way.
      let savedPath: string | undefined;
      let saveNote = 'kept in memory only';
      try {
        const settings = await api.getSettings();
        const dir = String((settings?.workspace as { outputDir?: unknown } | undefined)?.outputDir || '').trim();
        const saved = await api.imageSave({
          dataUrl: res.dataUrl,
          defaultFilename: imageFileName(prompt, res.model || model || 'image'),
          ...(dir ? { dir } : {}),
        });
        if (saved?.saved) { savedPath = saved.path; saveNote = 'saved to ' + saved.path; }
        else if (saved?.canceled) saveNote = 'save canceled by the user';
        else saveNote = saved?.error || 'save failed';
      } catch (err) {
        saveNote = 'save failed: ' + (err instanceof Error ? err.message : String(err));
      }

      const bytes = res.bytes || 0;
      return {
        summary: `Image generated with ${res.model || model || 'the provider default'} — ${Math.round(bytes / 1024)} KB, ${saveNote}`,
        detail: 'prompt: ' + prompt + '\nmodel: ' + (res.model || model) + '\nbytes: ' + bytes + '\nfile: ' + (savedPath || '(not written)'),
        image: {
          dataUrl: res.dataUrl,
          model: res.model || model || 'image model',
          bytes,
          prompt,
          ...(savedPath ? { savedPath } : {}),
        },
      };
    },
  },
  // ---- Project folders (folders switch; sandbox enforced in the main process) ----
  {
    name: 'fs_list',
    description: 'List a directory inside a granted project folder (names, sizes, subfolders). Paths outside granted folders are refused.',
    argsHint: '{"path": "<absolute dir inside a granted folder>"}',
    run: async (args) => {
      await requirePermission('folders');
      const dir = str(args, 'path');
      if (!dir.trim()) throw new Error('fs_list requires a "path" argument (absolute directory path).');
      const res = await desktopApi()!.fsList(dir);
      if (!res.ok) throw new Error(res.reason || 'fs_list failed.');
      const items = res.items || [];
      return {
        summary: `${items.length} entries in ${dir}`,
        detail: items.map((i) => (i.dir ? '[dir] ' : '[file] ') + i.name + (i.size != null ? ' (' + i.size + ' B)' : '')).join('\n'),
      };
    },
  },
  {
    name: 'fs_read',
    description: 'Read a text file inside a granted project folder (up to 128 KB; says when truncated).',
    argsHint: '{"path": "<absolute file path>"}',
    run: async (args) => {
      await requirePermission('folders');
      const file = str(args, 'path');
      if (!file.trim()) throw new Error('fs_read requires a "path" argument.');
      const res = await desktopApi()!.fsRead(file, 128 * 1024);
      if (!res.ok) throw new Error(res.reason || 'fs_read failed.');
      return {
        summary: `Read ${res.bytes} B from ${file}` + (res.truncated ? ' (truncated)' : ''),
        detail: res.content || '',
      };
    },
  },
  {
    name: 'fs_search',
    description: 'Find files by glob pattern (e.g. *.rvt, plan*.md) under a granted folder, up to 4 levels deep.',
    argsHint: '{"root": "<absolute dir>", "pattern": "*.rvt"}',
    run: async (args) => {
      await requirePermission('folders');
      const root = str(args, 'root');
      const pattern = str(args, 'pattern');
      if (!root.trim() || !pattern.trim()) throw new Error('fs_search requires "root" and "pattern".');
      const res = await desktopApi()!.fsSearch(root, pattern);
      if (!res.ok) throw new Error(res.reason || 'fs_search failed.');
      const matches = res.matches || [];
      return {
        summary: `${matches.length} matches for ${pattern} under ${root}`,
        detail: matches.map((m) => (m.dir ? '[dir] ' : '[file] ') + m.path).join('\n'),
      };
    },
  },
  {
    name: 'fs_write',
    description: 'Create a NEW text file inside a granted project folder (never overwrites; 2 MB cap).',
    argsHint: '{"path": "<absolute file path>", "content": "<text>"}',
    run: async (args) => {
      await requirePermission('folders');
      const file = str(args, 'path');
      const content = str(args, 'content');
      if (!file.trim()) throw new Error('fs_write requires "path".');
      const res = await desktopApi()!.fsWrite(file, content);
      if (!res.ok) throw new Error(res.reason || 'fs_write failed.');
      return { summary: `Wrote ${res.bytes} B to ${res.path}` };
    },
  },
  // ---- Human decision gateway (ask_user) --------------------------------------
  {
    name: 'ask_user',
    description: 'Ask the user a question with 2-4 clickable options and WAIT for their answer. Use when a decision is theirs to make (style, budget, anything hard to undo) or the brief is ambiguous in a way that changes the result. The user can also type a free-text answer.',
    argsHint: '{"question": "<the decision to make>", "options": ["<option 1>", "<option 2>", "<option 3>"]}',
    run: async (args) => {
      const question = str(args, 'question');
      if (!question.trim()) throw new Error('ask_user requires a "question".');
      const options = (Array.isArray(args.options) ? args.options : [])
        .map((o) => (typeof o === 'string' ? o.trim() : ''))
        .filter(Boolean).slice(0, 4);
      panelPush?.({ kind: 'tool', name: 'ask_user', args, at: new Date().toISOString(), ok: true, summary: 'سوال از کاربر: ' + question.slice(0, 100) });
      // Resolve with the real human answer via the callback; the promise holds
      // the loop open until the user clicks an option or types one.
      const answer = await (async () => {
        if (!askUserSink) throw new Error('ask_user is unavailable in this runtime (no question channel).');
        return askUserSink({ question, options });
      })();
      return { summary: 'پاسخ کاربر: ' + answer.slice(0, 120), detail: 'question: ' + question + '\noptions: ' + JSON.stringify(options) + '\nanswer: ' + answer };
    },
  },
  // ---- Computer switch tools -------------------------------------------------
  {
    name: 'run_command',
    description: 'Run a shell command on this machine (30 s timeout, output captured). Requires the "Computer access" power switch. Use for builds, scripts, git, directory tools — anything a terminal can do.',
    argsHint: '{"command": "<shell command>"}',
    run: async (args) => {
      await requirePermission('computer');
      const command = str(args, 'command');
      if (!command.trim()) throw new Error('run_command requires a "command" argument.');
      const res = await desktopApi()!.sysExec(command);
      if (!res.ok) throw new Error(res.reason || 'run_command refused.');
      const out = [res.stdout ? '--- stdout ---\n' + res.stdout : '', res.stderr ? '--- stderr ---\n' + res.stderr : ''].filter(Boolean).join('\n');
      return { summary: `Exit ${res.code ?? '?'} — ${command.slice(0, 80)}`, detail: out || '(no output)' };
    },
  },
  {
    name: 'open_path',
    description: 'Open a file/folder with the OS default handler, or a URL in the browser. Requires the "Computer access" switch.',
    argsHint: '{"target": "<path or https URL>"}',
    run: async (args) => {
      await requirePermission('computer');
      const target = str(args, 'target');
      if (!target.trim()) throw new Error('open_path requires a "target".');
      const res = await desktopApi()!.sysOpen(target);
      if (!res.ok) throw new Error(res.reason || 'open_path refused.');
      return { summary: 'Opened ' + (res.opened || target) };
    },
  },
  // ---- Web (web switch) --------------------------------------------------------
  {
    name: 'web_search',
    description: 'Search the open web and get titles/URLs/snippets (DuckDuckGo). Use before answering factual/current questions you are unsure about.',
    argsHint: '{"query": "<search words>"}',
    run: async (args) => {
      await requirePermission('web');
      const query = str(args, 'query');
      if (!query.trim()) throw new Error('web_search requires a "query".');
      const res = await desktopApi()!.webSearch(query);
      if (!res.ok) throw new Error(res.reason || 'web_search failed.');
      const results = res.results || [];
      return {
        summary: results.length ? `${results.length} results for “${query}”` : 'No results.',
        detail: results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? '\n   ' + r.snippet.slice(0, 200) : ''}`).join('\n'),
      };
    },
  },
  {
    name: 'web_fetch',
    description: 'Fetch a URL and read the page as text (articles, docs, specs). Cite the URL in your answer.',
    argsHint: '{"url": "https://…"}',
    run: async (args) => {
      await requirePermission('web');
      const url = str(args, 'url');
      if (!url.trim()) throw new Error('web_fetch requires a "url".');
      const res = await desktopApi()!.webFetch(url);
      if (!res.ok) throw new Error(res.reason || 'web_fetch failed.');
      return {
        summary: `Read “${res.title || res.url}” (${res.bytes ?? 0} B${res.truncated ? ', truncated' : ''})`,
        detail: (res.text || '').slice(0, await detailCap()),
      };
    },
  },
  {
    name: 'web_download',
    description: 'Download a file from the web into a granted project folder (25 MB cap, never overwrites).',
    argsHint: '{"url": "https://…", "destPath": "<absolute path inside a granted folder>"}',
    run: async (args) => {
      await requirePermission('web');
      const url = str(args, 'url');
      const destPath = str(args, 'destPath');
      if (!url.trim() || !destPath.trim()) throw new Error('web_download requires "url" and "destPath".');
      const res = await desktopApi()!.webDownload(url, destPath);
      if (!res.ok) throw new Error(res.reason || 'web_download failed.');
      return { summary: `Downloaded ${res.bytes} B → ${res.path} (${res.contentType})` };
    },
  },
  {
    name: 'archdaily_import',
    description: 'Fetch an ArchDaily project page and return structured data: title, architects, location, year, article text, image URLs. Feed the essentials into design_preview to design from a real project.',
    argsHint: '{"url": "https://www.archdaily.com/<project>"}',
    run: async (args) => {
      await requirePermission('web');
      const url = str(args, 'url');
      if (!url.trim()) throw new Error('archdaily_import requires a "url".');
      const res = await desktopApi()!.webArchDaily(url);
      if (!res.ok) throw new Error(res.reason || 'archdaily_import failed.');
      const meta = [
        res.title ? 'Title: ' + res.title : '',
        res.architects ? 'Architects: ' + res.architects : '',
        res.location ? 'Location: ' + res.location : '',
        res.year ? 'Year: ' + res.year : '',
        res.imageUrls?.length ? 'Images: ' + res.imageUrls.slice(0, 6).join(', ') : '',
      ].filter(Boolean).join('\n');
      return {
        summary: `ArchDaily: ${res.title || res.url}`, 
        detail: (meta + '\n\n' + (res.textBody || res.body || '')).slice(0, await detailCap()),
      };
    },
  },
  {
    name: 'chat_history',
    description: 'Read the FULL current conversation (every message + every tool step) — use when the recent window is not enough.',
    argsHint: '{}',
    run: async () => {
      const full = getFullHistory();
      const lines: string[] = [];
      for (const t of full) {
        lines.push(`[${t.role}] ${t.content.slice(0, 2000)}`);
        for (const s of t.steps || []) lines.push(`  tool ${s.ok === false ? '✕' : '✓'} ${s.name || ''} ${s.summary || ''}`.trim());
      }
      return {
        summary: `${full.length} messages in this conversation (full dump)`,
        detail: lines.join('\n').slice(0, await detailCap()),
      };
    },
  },
  {
    name: 'memory_save',
    description: 'Persist a lasting memory about the user/project (preferences, constraints, decisions). Keep each memory one self-contained sentence.',
    argsHint: '{"text": "<one sentence>"}',
    run: async (args) => {
      await requirePermission('memory');
      const text = str(args, 'text');
      if (!text.trim()) throw new Error('memory_save requires "text".');
      const list = await addMemory(text, 'agent');
      return { summary: `Memory saved (${list.length} total): “${text.slice(0, 80)}”` };
    },
  },
  {
    name: 'memory_list',
    description: 'Read the currently saved memories.',
    argsHint: '{}',
    run: async () => {
      const list = await loadMemories();
      return { summary: list.length ? `${list.length} memories` : 'No memories saved yet.', detail: list.map((m) => '- ' + m.text).join('\n').slice(0, DETAIL_MAX) };
    },
  },
  {
    name: 'list_skills',
    description: 'List the skill catalog available in this runtime (SKILL.md frontmatter scan).',
    argsHint: '{}',
    run: async () => {
      const api = desktopApi();
      if (!api) throw new Error('Desktop runtime unavailable — skills need the desktop app.');
      const skills = await api.listSkills();
      return {
        summary: skills.length ? `${skills.length} skills available` : 'Skill catalog is empty in this runtime.',
        detail: skills.map((s) => `- ${s.name}: ${s.description || 'no description'}`).join('\n').slice(0, DETAIL_MAX),
      };
    },
  },
];

/**
 * Full-history provider: chatStore wires this so chat_history can dump the
 * entire conversation (messages + tool steps), not just the LLM window.
 */
let fullHistoryProvider: () => Array<{ role: 'user' | 'assistant'; content: string; steps?: Array<{ name?: string; summary?: string; ok?: boolean }> }> = () => [];
export function setFullHistoryProvider(fn: typeof fullHistoryProvider): void {
  fullHistoryProvider = fn;
}
function getFullHistory() {
  return fullHistoryProvider();
}

export const TOOL_CATALOG_BLOCK = TOOLS.map((t) => `- ${t.name}: ${t.description} Args JSON: ${t.argsHint}`).join('\n');

// ---- The loop -----------------------------------------------------------------

export interface LoopCallbacks {
  onStep: (step: ToolStep) => void;
  onText: (accumulated: string) => void; // live pre-text / final text as it streams
  shouldStop?: () => boolean;
  /**
   * ask_user (v1.10): hand the parsed question to the store/UI and resolve
   * with the human's answer (an option label or free text). The loop blocks
   * until the user answers — no timeout, no invented default.
   */
  onAskUser?: (q: { question: string; options: string[] }) => Promise<string>;
}

export interface LoopDeps {
  provider: {
    type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  streamChat: (
    provider: LoopDeps['provider'],
    messages: ChatMessage[],
    onDelta: (t: string) => void
  ) => Promise<ChatResult>;
  /**
   * Message content sent to the model for THIS turn. Present when the user
   * attached images: `userText` still drives routing, memory and the DB, while
   * the model receives text + image parts (OpenAI `image_url` / Anthropic blocks
   * — both adapters already map them).
   */
  userContent?: ChatMessage['content'];
}

function toolResultMessage(name: string, ok: boolean, summary: string, detail?: string): ChatMessage {
  const body = [
    `TOOL ${name} → ${ok ? 'OK' : 'ERROR'}`,
    summary,
    detail ? '--- raw (truncated) ---\n' + detail : '',
  ].filter(Boolean).join('\n');
  return { role: 'user', content: '[TOOL RESULT]\n' + body };
}

/**
 * Run one user prompt through the streaming tool loop. Returns the final
 * answer plus every step for the process panel. All failures propagate — the
 * caller renders them honestly.
 */
export async function runAgentLoop(
  userText: string,
  history: ChatMessage[],
  systemPrompt: string,
  deps: LoopDeps,
  cb: LoopCallbacks
): Promise<AgentLoopResult> {
  const startedAt = Date.now();
  const steps: ToolStep[] = [];
  const push = (s: ToolStep) => { steps.push(s); cb.onStep(s); };
  const stop = () => cb.shouldStop?.() === true;
  activeProvider = deps.provider;
  panelPush = push;
  askUserSink = cb.onAskUser
    ? (q) => { push({ kind: 'status', summary: '⏸ منتظر پاسخ تو…', at: new Date().toISOString() }); return cb.onAskUser!(q); }
    : null;

  // ---- v1.4 cognition wiring ----------------------------------------------
  const meter = newMeter();
  let runId: string | null = null;
  try {
    const started = await dbOp<{ id: string }>('run/start', { task: userText.slice(0, 300), provider: deps.provider.type, model: deps.provider.model });
    runId = started.id;
    meter.runId = runId;
    resetWorking(userText);
    const decision = routeTurn(userText, true);
    await traceRoute(runId, userText, decision);
  } catch { /* db unavailable (fresh install) — loop must still work */ }

  // ---- Experiential learning: the WRITE side (v1.11) ------------------------
  // ruleLearning + experienceLearning shipped in v1.4 but nothing ever called
  // them: the lessons table stayed empty, so the memory block always compiled
  // to "" and the agent never learned from a correction. Both writes live HERE
  // — one site, so Chat and the Task-mode build phases cannot drift apart and
  // the simulator exercises them. They must never break a run (a fresh install
  // has no DB yet) and never claim a lesson that did not really land (learn()
  // returns false when the write fails).
  const learnNote = (summary: string) => push({ kind: 'status', summary, at: new Date().toISOString() });

  /** A user correction ("نه، اشتباهه…") becomes a durable rule immediately. */
  const learnFromUserTurn = async (): Promise<void> => {
    try {
      const assistants = getFullHistory().filter((m) => m.role === 'assistant');
      const lastTurn = assistants[assistants.length - 1];
      const lastStep = lastTurn?.steps?.[lastTurn.steps.length - 1];
      const lastAction = lastStep?.summary
        || (typeof lastTurn?.content === 'string' ? lastTurn.content.slice(0, 160) : '');
      const rule = await learnFromFeedback(userText, lastAction);
      if (rule) learnNote('🧠 از بازخورد تو قانون ساختم: ' + rule);
    } catch { /* feedback learning is additive — never blocks the turn */ }
  };

  /** Reflect on a finished run: durable lessons + tool win/loss stats. */
  const reflectOnRun = async (status: 'done' | 'error' | 'stopped'): Promise<void> => {
    try {
      const toolNames = (failed: boolean) => [...new Set(
        steps
          .filter((s) => s.kind === 'tool' && s.name && (s.ok === false) === failed)
          .map((s) => s.name as string)
      )];
      const toolsFailed = toolNames(true);
      const x: RunExperience = {
        runId: runId ?? '',
        task: userText.slice(0, 300),
        status,
        toolsUsed: [...new Set(toolNames(false).concat(toolsFailed))],
        toolsFailed,
        userComplaint: /(^|\s)(نه|اشتباه|غلط|no|wrong|nope)(\s|$)/i.test(userText),
      };
      for (const rule of await reflect(x)) learnNote('🧠 درس ثبت شد: ' + rule);
    } catch { /* reflection is additive — never masks the run's real outcome */ }
  };

  // Feedback belongs to the PREVIOUS turn; process it before this one starts so
  // the captured rule shows up in this run's step panel.
  await learnFromUserTurn();

  // --------------------------------------------------------------------------

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-20),
    { role: 'user', content: deps.userContent ?? userText },
  ];

  /**
   * Token diet (v1.3): older [TOOL RESULT] payloads are compacted to their
   * summary + a short tail; only the most recent result keeps full detail.
   * The model keeps every fact it needs to continue, without re-billing the
   * whole 60k-char payload on each iteration.
   */
  const compactToolResults = () => {
    const idxs = messages.map((m, i) => (m.role === 'user' && typeof m.content === 'string' && m.content.startsWith('[TOOL RESULT]') ? i : -1)).filter((i) => i >= 0);
    if (idxs.length <= 1) return;
    for (const i of idxs.slice(0, -1)) {
      const lines = (messages[i].content as string).split('\n');
      const head: string[] = [];
      let cutting = false;
      for (const line of lines) {
        if (line.startsWith('--- raw')) { cutting = true; head.push(line); continue; }
        if (!cutting) head.push(line);
        else if (head.length < 6) head.push(line.slice(0, 200));
      }
      messages[i] = { role: 'user', content: head.join('\n').slice(0, 600) };
    }
  };

  let finalText = '';
  let model = deps.provider.model;
  let tokensUsed = 0;
  let lastResult: ChatResult | null = null;
  let design: (DesignResult & { seed: number }) | undefined;
  let image: GeneratedImageTurn | undefined;

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    if (stop()) {
      // Stop is an outcome too: the run is still reflected on before it aborts
      // (reflection never throws, so the abort error below is untouched).
      await reflectOnRun('stopped');
      throw new Error('aborted');
    }
    let acc = '';
    let result: ChatResult;
    try {
      result = await deps.streamChat(deps.provider, messages, (delta) => {
        acc += delta;
        // Stream only the human-readable part (hide the raw tool JSON while typing).
        const visible = acc.split('```tool')[0];
        cb.onText(visible);
      });
    } catch (err) {
      await reflectOnRun('error'); // a dead provider is an experience, not silence
      throw err;
    }
    lastResult = result;
    model = result.model || model;
    tokensUsed += result.tokensUsed || 0;
    meterCall(meter, Math.ceil((systemPrompt.length + userText.length) / 4), result.tokensUsed || 0);

    const turn = parseAssistantTurn(result.content);
    if (!turn.call) {
      // v1.10: a ```ask-user block is also a "stop and wait" outcome even
      // without the ask_user tool — parse it and route it through the same
      // human-decision channel.
      const q = parseAgentQuestion(result.content);
      if (q && askUserSink) {
        push({ kind: 'tool', name: 'ask_user', args: q, at: new Date().toISOString(), ok: true, summary: 'سوال از کاربر: ' + q.question.slice(0, 100) });
        const answer = await askUserSink(q);
        finalText = stripToolBlocks(result.content);
        messages.push({ role: 'assistant', content: result.content });
        messages.push(toolResultMessage('ask_user', true, 'پاسخ کاربر: ' + answer));
        continue; // the model continues with the answer in context
      }
      finalText = stripToolBlocks(result.content);
      cb.onText(finalText);
      break;
    }

    // There IS a tool call: show any pre-text, execute, feed the result back.
    if (turn.before) finalText = turn.before;
    const { name, args } = turn.call;
    const toolDef = TOOLS.find((t) => t.name === name);
    push({ kind: 'tool', name, args, at: new Date().toISOString(), summary: 'Running ' + name + '…' });
    messages.push({ role: 'assistant', content: result.content });

    if (!toolDef) {
      const known = TOOLS.map((t) => t.name).join(', ');
      push({
        kind: 'tool', name, args, at: new Date().toISOString(), ok: false,
        summary: `Unknown tool "${name}"`,
        detail: 'Available tools: ' + known,
      });
      messages.push(toolResultMessage(name, false, `Unknown tool "${name}".`, 'Available tools: ' + known));
      continue;
    }

    try {
      const out = await toolDef.run(args);
      if (out.design) design = out.design;
      if (out.image) image = out.image;
      push({
        kind: 'tool', name, args, at: new Date().toISOString(), ok: true,
        summary: out.summary, detail: out.detail,
      });
      messages.push(toolResultMessage(name, true, out.summary, out.detail));
      if (runId) {
        void dbOp('tool/log', { runId, tool: name, args, ok: true, ms: 0, resultHash: contentHash(out.detail || out.summary || ''), resultSummary: out.summary }).catch(() => undefined);
        void recordToolUse(name, userText.slice(0, 40)).catch(() => undefined);
        noteFact(`${name} → ${out.summary?.slice(0, 80) || 'ok'}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      push({
        kind: 'tool', name, args, at: new Date().toISOString(), ok: false,
        summary: name + ' failed: ' + msg.slice(0, 140), detail: msg.slice(0, DETAIL_MAX),
      });
      messages.push(toolResultMessage(name, false, 'Tool failed: ' + msg));
      if (runId) {
        void dbOp('tool/log', { runId, tool: name, args, ok: false, ms: 0, resultHash: contentHash(msg), resultSummary: msg.slice(0, 200) }).catch(() => undefined);
      }
    }
    // Loop continues: the model now sees the tool result and answers.
    compactToolResults();
  }

  // Lessons + tool win/loss stats for a run that reached its answer.
  await reflectOnRun('done');

  askUserSink = null; // no question can outlive its own run
  panelPush = null;
  // ---- v1.4: self-eval + honest flush -------------------------------------
  try {
    const self = await computeSelfState();
    await flushRun(meter, {
      provider: deps.provider.type, model, status: 'done', steps: steps.length,
      idealGap: self.idealGap, oughtGap: self.oughtGap,
    });
  } catch { /* never block the answer on bookkeeping */ }

  // Never dead-end (v1.3): if the loop exits because the iteration budget ran
  // out (rather than a clean no-tool answer), force one plain final answer.
  if (!finalText && messages.length && messages[messages.length - 1].role === 'user' && typeof messages[messages.length - 1].content === 'string' && (messages[messages.length - 1].content as string).startsWith('[TOOL RESULT]')) {
    push({ kind: 'status', summary: 'Iteration budget reached — writing the final answer now.', at: new Date().toISOString() });
    const final = await deps.streamChat(deps.provider, [...messages, { role: 'user', content: 'TOOL BUDGET EXHAUSTED — no more tool calls. Write your best answer to the user NOW from what you have.' }], () => {});
    tokensUsed += final.tokensUsed || 0;
    finalText = stripToolBlocks(final.content) || finalText;
  }

  if (!finalText && lastResult) finalText = stripToolBlocks(lastResult.content);
  return {
    content: finalText || 'ابزارها اجرا شدند اما پاسخ متنی تولید نشد — دوباره بپرس یا Stop بزن.',
    steps,
    model,
    tokensUsed,
    latency: Date.now() - startedAt,
    ...(design ? { design } : {}),
    ...(image ? { image } : {}),
  };
}

// ---- System prompt (truthful capability statement + protocol) ------------------

/** Live MCP tool catalog for the prompt (best-effort; empty on failure). */
async function liveMcpCatalog(): Promise<string> {
  try {
    const api = desktopApi();
    if (!api?.mcpAllTools) return '';
    const catalog = await api.mcpAllTools();
    if (!Array.isArray(catalog) || !catalog.length) return '';
    return catalog.map((t) => `${t.server}.${t.name}: ${(t.description || '').slice(0, 110)}`).join('\n');
  } catch {
    return '';
  }
}

export async function buildSystemPrompt(context?: string): Promise<string> {
  const api = desktopApi();
  const memories: MemoryItem[] = api ? await loadMemories() : [];
  const injected = injectMemories(memories, 10);
  const learnings: LearningItem[] = api ? await loadLearnings() : [];
  const lessons = injectLearnings(learnings, 8);
  const mcpCatalog = await liveMcpCatalog();
  const perms = await loadPermissions();
  return [
    identityBlock(),
    perms.truth ? veritasPromptBlock() : '',
    '',
    'You are running inside DAEDALUS Studio (desktop). You can DO things, not just talk:',
    '',
    'TOOLS — to use one, output exactly a fenced block and stop your turn:',
    '```tool',
    '{"name": "<tool name>", "args": {…}}',
    '```',
    TOOL_CATALOG_BLOCK,
    mcpCatalog ? 'MCP SERVER TOOLS (call via mcp_tool — every enabled server is usable in the same conversation):\n' + mcpCatalog : '',
    'Rules: one tool call per turn; after each [TOOL RESULT] message, continue the task or call the next tool; never fabricate a tool result; if a tool fails, tell the user the real error and try an alternative once.',
    ASK_USER_GUIDANCE,
    'You have MANY tools — use them liberally: search the web when unsure of facts, read the project folder before touching files, run the design engine for briefs, chain several tools (including mcp_tool across servers) to complete complex tasks end to end. When a picture carries the idea further than text — a concept render, axonometric, facade study or mood board — call image_generate and report the file path it returns; never claim an image exists unless the tool returned real bytes. A denial error names the exact permission switch the user can flip in the 🛡 drawer — tell them which switch and move on.',
    '',
    'ARCHITECTURE STANDARDS (rules of thumb — sanity-check designs against them, clearly labeled as heuristics, NOT building code):',
    '- Room minimums: bedroom ≥ 9 m², living ≥ 16 m², office ≥ 8 m², classroom ≥ 45 m², bathroom ≥ 3 m², corridor width ≥ 1.5 m (2.4 m preferred for offices).',
    '- Vertical cores: 1 stair up to 3 levels; 2 stairs from 4 levels; add lifts from 4 levels (1 per ~180 users, min 2 above 10). Core ≈ 3.6×2.6 m per shaft pair.',
    '- Structural spans: 4.5–9.5 m typical for reinforced concrete; flag grids outside this range.',
    '- Net-to-gross efficiency: aim ≥ 70% (walls+circulation ≈ 15–25%).',
    '- Daylight: prefer perimeter depth ≤ 7 m from a window wall; surface openings 25–55% depending on climate/glazing.',
    '- Keep answers quantitative: areas, percentages, counts, spans. Never invent tool outputs or standards; cite what came from a tool.',
    '',
    'ANSWERS: match the user\'s language (Persian input → Persian answer, English → English). Be concrete with numbers and honest about unknowns. After a successful design_preview, summarize the concept, scores and the Revit plan; offer to execute it in Revit. When you used web sources, list their URLs.',
    '',
    'WORKSPACE FOLDERS (granted by the user — fs tools work inside these; prefer them for all file work):\n' + (context || '(no folder attached yet)'),
    '',
    injected ? 'USER MEMORIES (remember these):\n' + injected : '',
    lessons ? 'LESSONS FROM PAST CONVERSATIONS (apply these; add new ones with agent_learn when the user corrects you):\n' + lessons : '',
    context ? 'APP CONTEXT: ' + context : '',
  ].filter(Boolean).join('\n');
}
