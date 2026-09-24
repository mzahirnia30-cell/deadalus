// Token, context-cache and prompt-compilation primitives for the Cognitive Core.
import type {
  CognitiveMessage,
  ContextBudget,
  ContextSnapshot,
  ContextSource,
  KnowledgeNode,
  MemoryItem,
  Skill,
  TokenLedgerEntry,
  TokenUsage,
} from './cognitiveTypes';

function uid(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export function estimateTokens(value: string): number {
  if (!value) return 0;
  // A conservative provider-independent estimate. It is intentionally stable
  // enough for budgeting and UI accounting; providers still report final usage.
  const characters = [...value].length;
  const words = value.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(characters * 0.28 + words * 0.12));
}

export function estimateMessageTokens(message: CognitiveMessage): number {
  return estimateTokens(`${message.role}\n${message.content}`) + (message.tokens || 0);
}

function compact(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function signature(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export class DeduplicationEngine {
  private readonly seen = new Map<string, string>();

  constructor(private readonly maxEntries = 1000) {}

  deduplicate(messages: CognitiveMessage[]): { messages: CognitiveMessage[]; removed: number } {
    const output: CognitiveMessage[] = [];
    let removed = 0;
    const recent = new Set<string>();

    for (const message of messages) {
      const content = compact(message.content);
      if (!content) {
        removed += 1;
        continue;
      }
      const key = `${message.role}:${signature(content)}`;
      const duplicate = recent.has(key) || this.seen.get(key) === content;
      if (duplicate) {
        removed += 1;
        continue;
      }
      recent.add(key);
      this.seen.set(key, content);
      output.push(message);
    }

    while (this.seen.size > this.maxEntries) {
      const first = this.seen.keys().next().value as string | undefined;
      if (!first) break;
      this.seen.delete(first);
    }
    return { messages: output, removed };
  }

  clear(): void {
    this.seen.clear();
  }
}

interface CacheEntry {
  key: string;
  snapshot: ContextSnapshot;
  expiresAt: number;
  createdAt: number;
}

export class ContextCache {
  private readonly entries = new Map<string, CacheEntry>();

  constructor(
    private readonly ttlMs = 10 * 60 * 1000,
    private readonly maxEntries = 40,
  ) {}

  key(runId: string, messages: CognitiveMessage[], systemPrompt: string): string {
    const body = JSON.stringify({
      runId,
      systemPrompt,
      messages: messages.map((message) => ({
        role: message.role,
        content: compact(message.content),
        source: message.source,
      })),
    });
    return signature(body);
  }

  get(key: string): ContextSnapshot | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.snapshot;
  }

  put(key: string, snapshot: ContextSnapshot): void {
    this.entries.set(key, {
      key,
      snapshot,
      expiresAt: Date.now() + this.ttlMs,
      createdAt: Date.now(),
    });
    while (this.entries.size > this.maxEntries) {
      const first = this.entries.keys().next().value as string | undefined;
      if (!first) break;
      this.entries.delete(first);
    }
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

export class TokenBudgetManager {
  constructor(private readonly budget: ContextBudget) {}

  get available(): number {
    return Math.max(0, this.budget.limit - this.budget.reserve);
  }

  canFit(tokens: number): boolean {
    return tokens <= this.available;
  }

  trim(messages: CognitiveMessage[], systemTokens: number): { messages: CognitiveMessage[]; dropped: number; tokens: number } {
    const mutable = [...messages];
    let dropped = 0;
    let tokens = systemTokens + mutable.reduce((sum, message) => sum + estimateMessageTokens(message), 0);

    while (tokens > this.available && mutable.length > 1) {
      const removableIndex = mutable.findIndex((message) => message.role !== 'system');
      if (removableIndex < 0) break;
      tokens -= estimateMessageTokens(mutable[removableIndex]);
      mutable.splice(removableIndex, 1);
      dropped += 1;
    }

    return { messages: mutable, dropped, tokens };
  }
}

export class TokenAccounting {
  private readonly ledger: TokenLedgerEntry[] = [];

  record(runId: string, phase: TokenLedgerEntry['phase'], category: string, tokens: number): TokenLedgerEntry {
    const entry: TokenLedgerEntry = {
      id: uid('tok'),
      runId,
      phase,
      category,
      tokens: Math.max(0, Math.floor(tokens)),
      at: new Date().toISOString(),
    };
    this.ledger.push(entry);
    return entry;
  }

  usage(runId?: string): TokenUsage {
    const entries = runId ? this.ledger.filter((entry) => entry.runId === runId) : this.ledger;
    const sum = (phase: TokenLedgerEntry['phase']) => entries
      .filter((entry) => entry.phase === phase)
      .reduce((total, entry) => total + entry.tokens, 0);
    const input = sum('prompt') + sum('overhead');
    const output = sum('completion');
    const cached = sum('cache');
    const tool = sum('tool');
    return {
      input,
      output,
      cached,
      tool,
      total: input + output + tool,
    };
  }

  entries(runId?: string): TokenLedgerEntry[] {
    return runId ? this.ledger.filter((entry) => entry.runId === runId) : [...this.ledger];
  }

  clear(): void {
    this.ledger.length = 0;
  }
}

export interface CompiledContext {
  snapshot: ContextSnapshot;
  messages: CognitiveMessage[];
  cacheHit: boolean;
}

export interface PromptCompileInput {
  runId: string;
  systemPrompt: string;
  messages: CognitiveMessage[];
  sources?: ContextSource[];
  memories?: MemoryItem[];
  skills?: Skill[];
  graph?: KnowledgeNode[];
  budget?: ContextBudget;
}

export class PromptCompiler {
  constructor(
    private readonly deduplicator = new DeduplicationEngine(),
    private readonly cache = new ContextCache(),
  ) {}

  compile(input: PromptCompileInput): CompiledContext {
    const budget = input.budget || {
      limit: 114_688,
      reserve: 4096,
      maxMessages: 80,
      maxToolBytes: 24_000,
    };
    const systemMessage: CognitiveMessage = {
      id: uid('sys'),
      role: 'system',
      content: input.systemPrompt,
      at: new Date().toISOString(),
      source: 'daedalus-core',
      tokens: estimateTokens(input.systemPrompt),
    };
    const sourceMessages: CognitiveMessage[] = (input.sources || [])
      .slice(0, Math.max(1, Math.floor(budget.maxToolBytes / 512)))
      .map((source) => ({
        id: uid('ctx'),
        role: 'user' as const,
        content: `[context:${source.type}:${source.id}] ${source.label}\n${source.content}`,
        at: source.at,
        source: source.id,
        tokens: estimateTokens(source.content),
        metadata: { contextType: source.type, weight: source.weight ?? 1 },
      }));
    const memoryMessages: CognitiveMessage[] = (input.memories || [])
      .slice(0, 8)
      .map((memory) => ({
        id: uid('mem'),
        role: 'user' as const,
        content: `[memory:${memory.tier}:${memory.id}] ${memory.title || memory.text.slice(0, 60)}\n${memory.content || memory.text}`,
        at: memory.updatedAt || memory.at,
        source: `memory:${memory.id}`,
        tokens: estimateTokens(memory.content || memory.text),
        metadata: { memoryTier: memory.tier, score: memory.score ?? 0 },
      }));
    const skillMessages: CognitiveMessage[] = (input.skills || [])
      .slice(0, 6)
      .map((skill) => ({
        id: uid('skill'),
        role: 'system' as const,
        content: `[skill:${skill.id}:v${skill.version}] ${skill.name}\n${skill.steps.join('\n')}`,
        at: new Date().toISOString(),
        source: `skill:${skill.id}`,
        tokens: estimateTokens(`${skill.name}${skill.steps.join(' ')}`),
        metadata: { confidence: skill.confidence },
      }));
    const graphMessages: CognitiveMessage[] = (input.graph || [])
      .slice(0, 12)
      .map((node) => ({
        id: uid('graph'),
        role: 'user' as const,
        content: `[knowledge:${node.type}:${node.id}] ${node.label || node.title}: ${node.description || node.content || ''}`,
        at: node.createdAt || node.at,
        source: `graph:${node.id}`,
        tokens: estimateTokens(`${node.label || node.title}${node.description || node.content || ''}`),
        metadata: { score: node.score ?? 0 },
      }));

    const deduplicated = this.deduplicator.deduplicate([
      systemMessage,
      ...sourceMessages,
      ...memoryMessages,
      ...skillMessages,
      ...graphMessages,
      ...input.messages,
    ]);
    const budgetManager = new TokenBudgetManager(budget);
    const fitted = budgetManager.trim(deduplicated.messages.slice(-budget.maxMessages), estimateTokens(input.systemPrompt));
    const tokenEstimate = fitted.tokens;
    const now = new Date().toISOString();
    const cacheKey = this.cache.key(input.runId, fitted.messages, input.systemPrompt);
    const cached = this.cache.get(cacheKey);
    const snapshot: ContextSnapshot = {
      runId: input.runId,
      systemPrompt: input.systemPrompt,
      messages: fitted.messages,
      sources: input.sources || [],
      memory: input.memories || [],
      skills: input.skills || [],
      graphSummary: input.graph || [],
      budget,
      tokenEstimate,
      droppedMessages: fitted.dropped + deduplicated.removed,
      deduplicated: deduplicated.removed,
      cacheHit: Boolean(cached),
      compiledAt: now,
    };
    this.cache.put(cacheKey, snapshot);
    return { snapshot, messages: fitted.messages, cacheHit: Boolean(cached) };
  }
}
