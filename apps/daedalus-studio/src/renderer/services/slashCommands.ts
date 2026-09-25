import type { ElectronAPI } from '../types/electron';
import { addMemory, deleteMemory, loadMemories } from './memories';

export interface SlashCommand {
  name: string;
  description: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: 'help', description: 'List the commands available in Chat' },
  { name: 'skills', description: 'Show the skills available in this runtime — /skills search <q> · /skills get <org/repo> · /skills data <org/repo>' },
  { name: 'status', description: 'Show the configured provider and desktop runtime status' },
  { name: 'memory', description: 'Show, add or delete memories — /memory add <text> · /memory del <n> · /memory clear' },
  { name: 'growth', description: 'Show recorded usage and design-run counts' },
  { name: 'clear', description: 'Clear the conversation' },
];

export interface ParsedSlashCommand {
  name: string;
  args: string;
}

export function parseCommand(input: string): ParsedSlashCommand | null {
  const trimmed = String(input || '').trim();
  const match = /^\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!match) return null;
  return { name: match[1].toLowerCase(), args: (match[2] || '').trim() };
}

export function matchCommands(input: string): SlashCommand[] {
  const text = String(input || '').trimStart();
  if (!text.startsWith('/')) return [];
  const query = text.slice(1).split(/\s+/, 1)[0].toLowerCase();
  return SLASH_COMMANDS.filter((command) => command.name.startsWith(query));
}

function desktopApi(): ElectronAPI | null {
  if (typeof window === 'undefined' || !window.electronAPI || window.electronAPI.bridgeAvailable === false) {
    return null;
  }
  return window.electronAPI;
}

function helpText(): string {
  return [
    '**Chat commands**',
    ...SLASH_COMMANDS.map((command) => `- **/${command.name}** — ${command.description}`),
  ].join('\n');
}

export async function executeCommand(input: string): Promise<string | null> {
  const command = parseCommand(input);
  if (!command) return null;

  switch (command.name) {
    case 'help':
      return helpText();
    case 'clear':
      // The chat store owns clearing conversation state. This return value keeps
      // the service useful for direct callers without pretending to mutate it.
      return 'Conversation cleared.';
    case 'skills': {
      const api = desktopApi();
      if (!api) return 'The skill catalog is available in the desktop app, not in browser preview.';
      const args = command.args.trim();
      // /skills search <q> — Hugging Face library (hub-skill-library skill).
      if (/^search(\s|$)/i.test(args)) {
        const q = args.replace(/^search\s*/i, '').trim();
        if (!q) return 'Usage: **/skills search <query>** — e.g. /skills search revit';
        if (!api.hubSearch) return 'The Hub search bridge is unavailable in this build.';
        const res = await api.hubSearch(q);
        if (!res.hits.length) return `No Hub results for **${q}**${res.error ? ` (${res.error})` : ''}.`;
        return ['**Hub results**',
          ...res.hits.slice(0, 10).map((h) => `- **${h.repo}** (${h.kind})${h.hasSkill === true ? ' · SKILL.md ✅' : h.hasSkill === false ? ' · بدون SKILL.md' : ' · بررسی SKILL.md نشد'}${typeof h.downloads === 'number' ? ` · ${h.downloads} دانلود` : ''}`),
          '',
          '`/skills get <org/repo>` نصب · `/skills data <org/repo>` دیتاست',
        ].join('\n');
      }
      // /skills get <org/repo> — install a SKILL.md repo into the local catalog.
      if (/^get(\s|$)/i.test(args)) {
        const repo = args.replace(/^get\s*/i, '').trim();
        if (!repo) return 'Usage: **/skills get <org/repo>** — e.g. /skills get huggingface/skills';
        if (!api.hubInstall) return 'The Hub install bridge is unavailable in this build.';
        const kind = /^dataset[:/]/i.test(repo) ? 'dataset' : 'model';
        const id = repo.replace(/^(model|dataset)[:/]/i, '');
        const res = await api.hubInstall(id, kind);
        if (!res.ok) return `نصب نشد: ${res.error || 'unknown'}${res.hint ? ` — ${res.hint}` : ''}`;
        return [`نصب شد → \`${res.dir || id}\` · ${res.written?.length || 0} فایل`,
          ...(res.skipped?.length ? [`skipped (${res.skipped.length}):`, ...res.skipped.slice(0, 5).map((s) => `  - ${s.path} — ${s.reason}`)] : []),
        ].join('\n');
      }
      // /skills data <org/repo> — pull a dataset's data files (honest caps).
      if (/^(data|dataset)(\s|$)/i.test(args)) {
        const repo = args.replace(/^(data|dataset)\s*/i, '').trim();
        if (!repo) return 'Usage: **/skills data <org/repo>** — e.g. /skills data org/corpus';
        if (!api.hubData) return 'The dataset bridge is unavailable in this build.';
        const res = await api.hubData(repo);
        if (!res.ok) return `دانلود نشد: ${res.error || 'unknown'}${res.hint ? ` — ${res.hint}` : ''}`;
        return [`دیتاست → \`${res.dir || repo}\` · ${res.written?.length || 0} فایل`,
          ...(res.skipped?.length ? [`skipped (${res.skipped.length}):`, ...res.skipped.slice(0, 5).map((s) => `  - ${s.path} — ${s.reason}`)] : []),
        ].join('\n');
      }
      const skills = await api.listSkills();
      if (!skills.length) return 'No skills are available in this runtime.';
      return ['**Available skills**', ...skills.map((skill) => `- **${skill.name}** — ${skill.description || 'No description'}`),
        '',
        '`/skills search <q>` · `/skills get <org/repo>` · `/skills data <org/repo>`',
      ].join('\n');
    }
    case 'status': {
      const api = desktopApi();
      if (!api) return 'Desktop runtime is unavailable (browser preview).';
      const [settings, system] = await Promise.all([
        api.getSettings(),
        api.getSystemInfo().catch(() => null),
      ]);
      const providers = Array.isArray(settings.aiProviders)
        ? settings.aiProviders.filter((provider) => provider && provider.enabled)
        : [];
      const active = providers.find((provider) => Array.isArray(provider.models) && provider.models.some((model: any) => model.enabled));
      const model = active && Array.isArray(active.models) ? active.models.find((candidate: any) => candidate.enabled) : null;
      return [
        '**Status**',
        `- Runtime: ${system ? `${system.platform} / ${system.arch}` : 'desktop bridge connected'}`,
        `- Provider: ${active ? active.name : 'not configured'}`,
        `- Model: ${model ? model.name : 'not selected'}`,
        `- Electron: ${system ? system.electronVersion : 'unknown'}`,
      ].join('\n');
    }
    case 'memory': {
      const api = desktopApi();
      if (!api) return 'Memories are available in the desktop app, not in browser preview.';
      const args = command.args;
      const sub = args.split(/\s+/)[0]?.toLowerCase() || '';
      if (sub === 'add' || sub === 'remember') {
        const text = args.replace(/^\S+\s*/, '').trim();
        if (!text) return 'Usage: **/memory add <text>** — e.g. /memory add prefers brick facades';
        const list = await addMemory(text, 'user');
        return `Memory saved (${list.length} total).`;
      }
      const list = await loadMemories();
      if (sub === 'clear') {
        for (const m of list) await deleteMemory(m.id);
        return 'All memories deleted.';
      }
      if (sub === 'del' || sub === 'delete') {
        const n = parseInt(args.replace(/^\S+\s*/, ''), 10);
        if (!Number.isFinite(n) || !list[n - 1]) return 'Usage: **/memory del <number>** — pick the row number from /memory.';
        await deleteMemory(list[n - 1].id);
        return `Memory ${n} deleted.`;
      }
      if (!list.length) return 'No memories saved yet. Try **/memory add <text>** or just tell DAEDALUS to remember something.';
      return [
        `**Memories** · ${list.length} entr${list.length === 1 ? 'y' : 'ies'}`,
        ...list.slice(0, 12).map((m, i) => `${i + 1}. ${m.text}${m.source === 'agent' ? ' _(agent)_' : ''}`),
        '',
        '/memory add <text> · /memory del <n> · /memory clear',
      ].join('\n');
    }
    case 'growth': {
      const api = desktopApi();
      if (!api) return 'Usage data is available in the desktop app, not in browser preview.';
      const settings = await api.getSettings();
      const usage = settings.usage && typeof settings.usage === 'object'
        ? settings.usage as Record<string, unknown>
        : {};
      const designRuns = Array.isArray(settings.designMemory) ? settings.designMemory.length : 0;
      const savedMemories = Array.isArray(settings.memories) ? (settings.memories as unknown[]).length : 0;
      const pipelineRuns = Array.isArray(settings.autoPipelineRuns) ? settings.autoPipelineRuns.length : 0;
      const aiRuns = typeof usage.aiRuns === 'number' ? usage.aiRuns : 0;
      const tokens = typeof usage.tokensUsed === 'number' ? usage.tokensUsed : 0;
      if (!designRuns && !pipelineRuns && !aiRuns && !tokens) return 'No usage data recorded yet.';
      return [
        '**Recorded usage**',
        `- AI chat runs: ${aiRuns}`,
        `- Tokens used: ${tokens}`,
        `- Saved design runs: ${designRuns}`,
        `- Auto-pipeline runs: ${pipelineRuns}`,
        `- Saved memories: ${savedMemories}`,
      ].join('\n');
    }
    default:
      return null;
  }
}
