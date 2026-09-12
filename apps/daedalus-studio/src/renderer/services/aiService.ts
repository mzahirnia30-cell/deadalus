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

export type { ProviderConfig, ChatMessage, ChatOptions, ChatResult, ConnectionTestResult };

const ARCHITECTURAL_SYSTEM_PROMPT = `You are DAEDALUS, an expert AI architectural assistant. You specialize in:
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

const IMAGE_CONCEPT_PROMPT = `You are DAEDALUS, an expert AI architectural analyst. Analyze the provided image and generate an architectural concept interpretation.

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
      { role: 'system', content: ARCHITECTURAL_SYSTEM_PROMPT },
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
