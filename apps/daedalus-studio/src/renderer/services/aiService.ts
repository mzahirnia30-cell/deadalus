// AI Service Layer — routes all provider calls through the main process via IPC.
// Benefits: no CORS issues, API keys never leave the app, uniform timeout/error handling.
import type {
  ProviderConfig,
  ChatMessage,
  ChatOptions,
  ChatResult,
  ConnectionTestResult,
  TextPart,
  ImagePart,
} from '../types/electron';
import { identityBlock } from './agentIdentity';
import { veritasPromptBlock } from './cognition/veritas';
import { loadPermissions } from './permissions';

export type { ProviderConfig, ChatMessage, ChatOptions, ChatResult, ConnectionTestResult };

// The agent's voice, charter and vocabulary live in services/agentIdentity.ts —
// one source, shared by every prompt that speaks as the agent, so the persona
// cannot drift between features.
// The prompt is built lazily so the Veritas block reflects the CURRENT truth
// switch state instead of a module-load snapshot.
async function baseSystemPrompt(): Promise<string> {
  const perms = await loadPermissions().catch(() => null);
  return `${identityBlock()}${perms?.truth ? '\n\n' + veritasPromptBlock() : ''}`;
}

const ARCHITECTURAL_TAIL = `
Your specialised work areas:

1. Project Brief Analysis - extracting and organizing architectural requirements
2. Spatial Programming - room schedules, adjacency matrices, area calculations
3. Design Reasoning - preliminary design recommendations based on site conditions
4. Material Selection - appropriate materials based on budget, climate, aesthetic goals
5. Code Compliance - applicable building codes and regulations
6. Cost Estimation - order-of-magnitude cost estimates

Respond in structured markdown with clear headings. Be precise with dimensions, areas, and technical specifications. When information is missing, explicitly state what additional data would improve your analysis.

Structure your response with these sections:
## Summary
## Requirements
## Spatial Program
## Design Recommendations
## Material Suggestions
## Code Notes
## Next Steps`;

const IMAGE_CONCEPT_PROMPT = `${identityBlock()}

Analyze the provided image and generate an architectural concept interpretation.

Respond in structured markdown with these sections:
## Interpretation
What the image shows from an architectural perspective

## Spatial Analysis
Proportions, scale, spatial relationships

## Design Language
Style, materials, geometry

## Modeling Instructions
Steps to recreate or interpret this design

## Alternatives
Suggested improvements or variations`;

export class AIService {
  constructor(private config: ProviderConfig) {}

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult> {
    return window.electronAPI.aiChat(this.config, messages, options);
  }

  async analyzeBrief(brief: string, context?: {
    projectName?: string;
    projectType?: string;
    siteInfo?: string;
    constraints?: string[];
  }): Promise<ChatResult> {
    const userContent = [
      'Project Brief Analysis Request:',
      '',
      'Project Name: ' + (context?.projectName || 'Not specified'),
      'Project Type: ' + (context?.projectType || 'Not specified'),
      'Site Information: ' + (context?.siteInfo || 'Not provided'),
      'Constraints: ' + (context?.constraints?.join(', ') || 'None specified'),
      '',
      '--- PROJECT BRIEF ---',
      brief,
      '--- END BRIEF ---',
    ].join('\n');

    return this.chat([
      { role: 'system', content: await baseSystemPrompt() + ARCHITECTURAL_TAIL },
      { role: 'user', content: userContent },
    ]);
  }

  async analyzeImage(imageDataUrl: string, prompt?: string): Promise<ChatResult> {
    const textParts: TextPart[] = [{
      type: 'text',
      text: 'Analyze this image from an architectural perspective.' + (prompt ? '\nAdditional instructions: ' + prompt : ''),
    }];
    const imagePart: ImagePart = { type: 'image_url', image_url: { url: imageDataUrl } };

    return this.chat([
      { role: 'system', content: IMAGE_CONCEPT_PROMPT },
      { role: 'user', content: [...textParts, imagePart] },
    ]);
  }

  async testConnection(): Promise<ConnectionTestResult> {
    return window.electronAPI.aiTestConnection(this.config);
  }
}

// ---- Keyless built-in brain -------------------------------------------------
// Kilo's gateway answers its free-tier models with NO key at all (verified live
// 2026-09-18: POST {base}/chat/completions with {"model":"kilo-auto/free"} → 200,
// ~1.4s). So a fresh install, or settings whose providers were lost, still has a
// working chat instead of an error message. A configured provider always wins;
// this is only what `resolveProvider` falls back to, and the UI says so.
/** Keyless Kilo ids in order of preference — every one verified live 2026-09-18. */
// Keyless fallbacks, in order. Every id is verified against the live catalog by
// test/chat-kilo.test.mjs — ids drift, and a stale one answers 404
// model_not_found (deepseek/deepseek-v4-flash-0731:free did exactly that).
export const BUILTIN_FREE_MODELS = ['kilo-auto/free', 'nex-agi/nex-n2.5-mini:free', 'qwen/qwen3.8-27b:free', 'z-ai/glm-5.2:free'];

export const BUILTIN_FREE_PROVIDER: ProviderConfig = {
  type: 'openai',
  baseUrl: 'https://api.kilo.ai/api/gateway',
  apiKey: '',
  model: BUILTIN_FREE_MODELS[0],
};

/** True for the keyless built-in, so callers can label it honestly. */
export function isBuiltinProvider(config: ProviderConfig | null | undefined): boolean {
  return !!config && !config.apiKey && config.baseUrl.replace(/\/+$/, '') === BUILTIN_FREE_PROVIDER.baseUrl;
}

/**
 * The provider a feature should actually use: whatever is configured, or the
 * keyless Kilo free tier. Never null — a null here used to surface as "no LLM
 * provider configured" even though a free one was reachable all along.
 */
export function resolveProvider(settings: Parameters<typeof getActiveProviderConfig>[0]): ProviderConfig {
  return getActiveProviderConfig(settings) || BUILTIN_FREE_PROVIDER;
}

export function getActiveProviderConfig(settings: {
  aiProviders?: Array<{
    id: string;
    name: string;
    type: 'openai' | 'anthropic' | 'local' | 'custom' | 'glm' | 'opencode' | 'cursor';
    apiKey?: string;
    baseUrl?: string;
    enabled: boolean;
    models?: Array<{ id: string; name: string; enabled: boolean }>;
  }>;
  defaultModel?: string;
}): ProviderConfig | null {
  const providers = settings.aiProviders || [];

  // Prefer the provider holding the default model
  for (const provider of providers) {
    if (!provider.enabled) continue;
    const model = (provider.models || []).find(
      (m) => m.id === settings.defaultModel && m.enabled
    );
    if (model) {
      return {
        type: provider.type,
        baseUrl: provider.baseUrl || defaultBaseUrl(provider.type),
        apiKey: provider.apiKey || '',
        model: model.name,
      };
    }
  }

  // Fallback: first enabled provider with an enabled model
  for (const provider of providers) {
    if (!provider.enabled) continue;
    const model = (provider.models || []).find((m) => m.enabled);
    if (model) {
      return {
        type: provider.type,
        baseUrl: provider.baseUrl || defaultBaseUrl(provider.type),
        apiKey: provider.apiKey || '',
        model: model.name,
      };
    }
  }

  return null;
}

export function defaultBaseUrl(type: string): string {
  switch (type) {
    case 'openai': return 'https://api.openai.com/v1';
    case 'anthropic': return 'https://api.anthropic.com/v1';
    case 'local': return 'http://localhost:11434/v1';    case 'opencode': return 'https://opencode.ai/zen/v1';
    case 'glm': return 'https://open.bigmodel.cn/api/paas/v4';
    case 'cursor': return 'https://api.cursor.com/v1';
  default: return 'http://localhost:11434/v1';
}
}
