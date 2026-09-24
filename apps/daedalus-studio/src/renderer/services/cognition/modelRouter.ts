// modelRouter — which model for which task. Reads the configured providers
// (settings) and picks by profile: fast (short/smalltalk), balanced (default),
// deep (code/long reasoning). Falls back down the provider list; throws
// honestly when nothing is configured.
'use strict';

export interface ProviderConfig {
  id: string;
  kind: 'openai' | 'anthropic' | 'glm' | 'local';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  models?: string[];
}

export type Profile = 'fast' | 'balanced' | 'deep';

export interface ModelChoice { providerId: string; model: string; fallback: Array<{ providerId: string; model: string }> }

/** Heuristic preference: local first for fast, cloud for deep. */
export function pickModel(providers: ProviderConfig[], profile: Profile, current?: { providerId?: string; model?: string }): ModelChoice {
  const usable = providers.filter((p) => (p.kind === 'local' ? true : !!p.apiKey));
  if (!usable.length) {
    if (current?.providerId && current.model) return { providerId: current.providerId, model: current.model, fallback: [] };
    throw new Error('هیچ پروایدر فعالی پیکربندی نشده — در تنظیمات، پروایدر و کلید را اضافه کن');
  }
  const score = (p: ProviderConfig): number => {
    let s = 0;
    if (profile === 'fast' && p.kind === 'local') s += 2;
    if (profile === 'deep' && (p.kind === 'anthropic' || p.kind === 'openai')) s += 2;
    if (profile === 'balanced' && p.kind === 'openai') s += 1;
    if (current && p.id === current.providerId) s += 3; // stickiness — avoid surprise switches
    return s;
  };
  const ordered = [...usable].sort((a, b) => score(b) - score(a));
  const [best, ...rest] = ordered;
  const modelOf = (p: ProviderConfig): string =>
    profile === 'fast' ? (p.models?.find((m) => /flash|mini|fast|small/i.test(m)) || p.model || p.models?.[0] || 'default')
    : profile === 'deep' ? (p.models?.find((m) => /opus|pro|max|large/i.test(m)) || p.model || p.models?.[0] || 'default')
    : (p.model || p.models?.[0] || 'default');
  return {
    providerId: best.id,
    model: modelOf(best),
    fallback: rest.slice(0, 2).map((p) => ({ providerId: p.id, model: modelOf(p) })),
  };
}
