// Shared types for the Cognitive Core.
// These types deliberately stay provider-agnostic; persistence and UI adapters
// can use them without knowing which model produced a decision.
import type {
  ChatMessage,
  ContextBudget,
  ContextSource,
  TokenUsage,
} from '../types/electron';

export type { ChatMessage, ContextBudget, ContextSource, TokenUsage } from '../types/electron';

export type CognitiveMessage = {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  at: string;
  source?: string;
  tokens?: number;
  metadata?: Record<string, unknown>;
};

export type ContextSnapshot = {
  runId: string;
  systemPrompt: string;
  messages: CognitiveMessage[];
  sources: ContextSource[];
  memory: MemoryItem[];
  skills: Skill[];
  graphSummary: KnowledgeNode[];
  budget: ContextBudget;
  tokenEstimate: number;
  droppedMessages: number;
  deduplicated: number;
  cacheHit: boolean;
  compiledAt: string;
};

export type MemoryTier = 'short' | 'working' | 'episodic' | 'semantic' | 'procedural';
export type MemoryItem = {
  id: string;
  tier: MemoryTier;
  /** Display title (falls back to a text excerpt). */
  title?: string;
  text: string;
  /** Long-form body for the memory (tokenEngine renders title + content). */
  content?: string;
  at: string;
  /** Last update timestamp (ISO) — used for recency ranking. */
  updatedAt?: string;
  expiresAt?: string;
  tags: string[];
  /** Retrieval score at recall time (0..1). */
  score?: number;
  source: 'user' | 'agent' | 'tool' | 'system';
  confidence: number;
  metadata?: Record<string, unknown>;
};

export type ExperienceOutcome = 'success' | 'partial' | 'failure' | 'rejected';
export type Experience = {
  id: string;
  runId: string;
  goal: string;
  action: string;
  outcome: ExperienceOutcome;
  evidence: string;
  at: string;
  confidence: number;
  tags: string[];
};

export type FeedbackRule = {
  id: string;
  trigger: string;
  action: string;
  confidence: number;
  successes: number;
  failures: number;
  sourceExperienceId?: string;
  at: string;
};

export type KnowledgeNode = {
  id: string;
  type: 'concept' | 'constraint' | 'artifact' | 'decision' | 'skill' | 'memory';
  title: string;
  /** Human label used when rendering the node (falls back to title). */
  label?: string;
  content?: string;
  /** Short description shown next to the label. */
  description?: string;
  at: string;
  createdAt?: string;
  confidence: number;
  /** Retrieval/graph-proximity score (0..1). */
  score?: number;
  tags: string[];
};

export type KnowledgeEdge = {
  id: string;
  from: string;
  to: string;
  type: 'supports' | 'contradicts' | 'uses' | 'refines' | 'depends_on' | 'produced_by';
  evidence?: string;
  confidence: number;
};

export type Skill = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  trigger: string[];
  /** Ordered execution steps (rendered into the compiled context). */
  steps: string[];
  /** Confidence from recorded success rate (0..1). */
  confidence?: number;
  version: string;
  source: 'builtin' | 'user' | 'learned';
  enabled: boolean;
  at: string;
};

export type AgentRecord = {
  id: string;
  name: string;
  capability: string;
  model?: string;
  status: 'available' | 'busy' | 'offline';
  costPerMillion?: number;
  latencyMs?: number;
  contextLength: number;
  riskTolerance: number;
  enabled: boolean;
};

export type AgentDatabase = {
  agents: AgentRecord[];
  runs: AgentRunRecord[];
  memories: MemoryItem[];
  experiences: Experience[];
  rules: FeedbackRule[];
  knowledgeNodes: KnowledgeNode[];
  knowledgeEdges: KnowledgeEdge[];
  skills: Skill[];
  traces: TraceEvent[];
};

export type AgentRunRecord = {
  id: string;
  runId: string;
  agentId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  completedAt?: string;
  inputTokens: number;
  outputTokens: number;
  risk: number;
  confidence: number;
  decision?: RouteDecision;
  model?: string;
  error?: string;
};

export type RouteDecision = {
  id: string;
  runId: string;
  selected: string;
  reason: string;
  score: number;
  alternatives: string[];
  at: string;
};

export type HumanDecisionRequest = {
  id: string;
  runId: string;
  action: string;
  reason: string;
  risk: number;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  at: string;
  deadlineAt?: string;
};

export type TraceEvent = {
  id: string;
  at: string;
  runId: string;
  type: 'context' | 'route' | 'token' | 'memory' | 'skill' | 'knowledge' | 'learning' | 'decision' | 'risk' | 'model' | 'agent' | 'database' | 'self-elevation';
  actor: string;
  summary: string;
  detail?: Record<string, unknown>;
};

export type TokenLedgerEntry = {
  id: string;
  runId: string;
  at: string;
  phase: 'prompt' | 'completion' | 'tool' | 'cache' | 'memory' | 'overhead';
  category: string;
  tokens: number;
};

export type CognitiveCoreConfig = {
  contextBudget: ContextBudget;
  maxMemories: number;
  maxExperiences: number;
  maxRules: number;
  maxSkills: number;
  maxTraceEvents: number;
  humanGatewayEnabled: boolean;
  highRiskThreshold: number;
  lowConfidenceThreshold: number;
};

export type CognitiveCoreState = {
  memories: MemoryItem[];
  experiences: Experience[];
  rules: FeedbackRule[];
  knowledgeNodes: KnowledgeNode[];
  knowledgeEdges: KnowledgeEdge[];
  skills: Skill[];
  agents: AgentRecord[];
  traces: TraceEvent[];
  pendingDecisions: HumanDecisionRequest[];
  ledger: TokenLedgerEntry[];
  database: AgentDatabase;
};

export type CognitiveRunReport = {
  runId: string;
  contextTokens: number;
  estimatedCompletionTokens: number;
  route: RouteDecision;
  modelRoute: RouteDecision;
  risk: number;
  confidence: number;
  memories: MemoryItem[];
  skills: Skill[];
  graphSummary: KnowledgeNode[];
  pendingDecisions: HumanDecisionRequest[];
  traces: TraceEvent[];
  selfElevation: { from: string; to: string; reason: string };
  database: Record<string, number>;
};

export type CognitiveCoreSnapshot = {
  runId?: string;
  usage: TokenUsage;
  route?: RouteDecision;
  modelRoute?: RouteDecision;
  memoryCount: number;
  skillCount: number;
  graphNodeCount: number;
  traceCount: number;
  pendingDecisions: HumanDecisionRequest[];
  experiences: Experience[];
  rules: FeedbackRule[];
  risks: CognitiveRunReport['risk'][];
  selfElevation: CognitiveRunReport['selfElevation'];
  database: Record<string, number>;
};
