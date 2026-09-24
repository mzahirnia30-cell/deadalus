// Auto pipeline — one prompt, two models, honest token economics.
// Phase 1 PLAN: Grok 4.6 (api.x.ai) turns the brief into a plan JSON.
// Phase 2 DESIGN: GPT-6 Astra (api.openai.com) expands the plan into the final
// deliverable. Usage is logged per phase so /growth can show where tokens went.
import { getActiveProviderConfig, isBuiltinProvider, resolveProvider } from './aiService';
import type { ChatMessage, ProviderConfig } from '../types/electron';

const BRIEF_SYSTEM = `You are the planning half of DAEDALUS, an AI architect.
Turn the user's brief into a tight execution plan for a design model. Output ONLY
valid JSON matching exactly:
{"summary":string,"spaces":[{"name":string,"count":number,"areaM2":number}],"levels":number,
 "constraints":string[],"design_directives":string[],"risks":string[]}
Rules: areas in m2, realistic for the stated program; directives concrete enough
for another model to draw from; max 12 spaces; no prose outside the JSON.`;

const DESIGN_SYSTEM = `You are the design half of DAEDALUS. You receive a plan JSON
(summary, spaces with areas, levels, constraints, design directives) and produce
the full design response in markdown: concept narrative, per-level spatial table
(room | area m2 | notes), massing and orientation rationale, facade/material
direction, structural & code notes, and a one-paragraph handoff to the Revit/BIM
pipeline. Follow the plan exactly — do not invent new spaces; flag conflicts in
"Code Notes" instead. Be specific with numbers.`;

export interface AutoPhaseResult {
  phase: 'plan' | 'design';
  provider: string;
  model: string;
  content: string;
  tokensUsed: number;
  latency: number;
}

export interface AutoPipelineResult {
  plan: AutoPhaseResult;
  design: AutoPhaseResult;
  totalTokens: number;
  at?: string;
}

// Providers by role, resolved from the same settings the app already maintains.
// PLAN prefers a provider running grok-4.6; DESIGN prefers gpt-6-astra; both
// fall back to the active default provider (stated honestly in the report).
async function resolveRole(role: 'plan' | 'design'): Promise<{ config: ProviderConfig; source: string }> {
  const settings = await window.electronAPI.getSettings();
  const providers = ((settings.aiProviders as Array<Record<string, unknown>>) || []).filter((p) => p.enabled);
  const wantModel = role === 'plan' ? 'grok-4.6' : 'gpt-6-astra';
  for (const p of providers) {
    const models = (p.models as Array<{ name: string; enabled?: boolean }>) || [];
    if (models.some((m) => m.enabled !== false && m.name === wantModel)) {
      const cfg = getActiveProviderConfig({ aiProviders: [p as never], defaultModel: wantModel } as never);
      if (cfg) return { config: cfg, source: String(p.name) };
    }
  }
  // No role-specific provider: use whatever is configured, else the keyless
  // Kilo free tier — and say which one it is instead of pretending.
  const fallback = resolveProvider(settings as never);
  const source = isBuiltinProvider(fallback)
    ? 'keyless built-in (Kilo free tier)'
    : 'fallback (' + (settings.defaultModel || 'active provider') + ')';
  return { config: fallback, source };
}

async function runPhase(role: 'plan' | 'design', messages: ChatMessage[], maxTokens: number): Promise<AutoPhaseResult> {
  const { config, source } = await resolveRole(role);
  const result = await window.electronAPI.aiChat(config, messages, {
    temperature: role === 'plan' ? 0.4 : 0.7,
    maxTokens,
  });
  return {
    phase: role,
    provider: source,
    model: result.model || config.model,
    content: result.content,
    tokensUsed: result.tokensUsed,
    latency: result.latency,
  };
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (fenced ? fenced[1] : text).trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Plan phase did not return JSON. Raw head: ' + raw.slice(0, 200));
  return JSON.parse(raw.slice(start, end + 1));
}

export async function recordRun(r: AutoPipelineResult): Promise<void> {
  try {
    const raw = await window.electronAPI.getSettings();
    const runs = Array.isArray(raw.autoPipelineRuns) ? (raw.autoPipelineRuns as unknown[]) : [];
    await window.electronAPI.saveSettings({
      ...raw,
      autoPipelineRuns: [...runs, { ...r, at: new Date().toISOString() }].slice(-50),
    });
  } catch {
    // browser preview: run log stays in-memory only
  }
}

export async function lastRuns(n = 5): Promise<Array<AutoPipelineResult & { at?: string }>> {
  try {
    const raw = await window.electronAPI.getSettings();
    const runs = Array.isArray(raw.autoPipelineRuns) ? (raw.autoPipelineRuns as Array<AutoPipelineResult & { at?: string }>) : [];
    return runs.slice(-n).reverse();
  } catch {
    return [];
  }
}

export async function runAutoPipeline(brief: string): Promise<AutoPipelineResult> {
  const planRes = await runPhase('plan', [
    { role: 'system', content: BRIEF_SYSTEM },
    { role: 'user', content: brief },
  ], 1500);
  if (!planRes.content.trim()) throw new Error('Plan phase returned empty output');
  const plan = extractJson(planRes.content);
  const designRes = await runPhase('design', [
    { role: 'system', content: DESIGN_SYSTEM },
    { role: 'user', content: 'Plan JSON:\n' + JSON.stringify(plan, null, 2) + '\n\nOriginal brief:\n' + brief },
  ], 3000);

  const result: AutoPipelineResult = {
    plan: planRes,
    design: designRes,
    totalTokens: planRes.tokensUsed + designRes.tokensUsed,
  };
  await recordRun(result);
  return result;
}
