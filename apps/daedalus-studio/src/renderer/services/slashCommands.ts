import type { ElectronAPI } from '../types/electron';

export interface SlashCommand {
  name: string;
  description: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: 'help', description: 'List the commands available in Chat' },
  { name: 'skills', description: 'Show the skills available in this runtime' },
  { name: 'status', description: 'Show the configured provider and desktop runtime status' },
  { name: 'memory', description: 'Show saved design-memory entries' },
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
      const skills = await api.listSkills();
      if (!skills.length) return 'No skills are available in this runtime.';
      return ['**Available skills**', ...skills.map((skill) => `- **${skill.name}** — ${skill.description || 'No description'}`)].join('\n');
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
      if (!api) return 'Design memory is available in the desktop app, not in browser preview.';
      const settings = await api.getSettings();
      const entries = Array.isArray(settings.designMemory) ? settings.designMemory : [];
      if (!entries.length) return 'No design memory saved yet.';
      const valid = entries.filter((entry) => entry && typeof entry === 'object') as Array<Record<string, unknown>>;
      const lines = valid.slice(0, 8).map((entry) => {
        const prompt = typeof entry.prompt === 'string' ? entry.prompt : 'Unnamed brief';
        const score = typeof entry.overall === 'number' ? ` · score ${entry.overall}` : '';
        return `- ${prompt}${score}`;
      });
      return [`**Design memory** · ${valid.length} saved entr${valid.length === 1 ? 'y' : 'ies'}`, ...lines].join('\n');
    }
    case 'growth': {
      const api = desktopApi();
      if (!api) return 'Usage data is available in the desktop app, not in browser preview.';
      const settings = await api.getSettings();
      const usage = settings.usage && typeof settings.usage === 'object'
        ? settings.usage as Record<string, unknown>
        : {};
      const designRuns = Array.isArray(settings.designMemory) ? settings.designMemory.length : 0;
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
      ].join('\n');
    }
    default:
      return null;
  }
}
