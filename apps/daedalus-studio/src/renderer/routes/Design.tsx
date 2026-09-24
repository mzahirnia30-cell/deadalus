import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BriefAssistant } from '../components/agent/BriefAssistant';
import { ImageConcept } from '../components/agent/ImageConcept';
import { RevitDesignTool } from '../components/agent/RevitDesignTool';
import { FloorPlanGenerator } from '../components/agent/FloorPlanGenerator';
import { TenjinDesignTool } from '../components/agent/TenjinDesignTool';
import { PromptRevitTool } from '../components/agent/PromptRevitTool';
import { isBuiltinProvider, resolveProvider } from '../services/aiService';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';

type DesignTab = 'assistant' | 'image-concept' | 'revit' | 'floor-plan' | 'tenjin' | 'prompt-revit';

const tabs: Array<{ id: DesignTab; label: string; description: string }> = [
  { id: 'assistant', label: 'Brief Assistant', description: 'Deterministic structured brief analysis - requirements, program, massing, cost. No AI provider needed.' },
  { id: 'image-concept', label: 'Image to Concept', description: 'Local pixel/palette analysis always; deep architectural interpretation with a vision model' },
  { id: 'revit', label: 'Design in Revit', description: 'Brief to Revit massing: levels, shell walls, slabs and zoned rooms executed through the live Revit MCP bridge' },
  { id: 'floor-plan', label: 'Floor Plan', description: 'Deterministic schematic zoning plans (SVG + JSON) from the spatial program' },
  { id: 'tenjin', label: 'Tenjin Reference', description: 'Rebuild Tenjin Business Center II (OMA, Fukuoka 2026) in Revit: verified program stack, 20 levels, podium+tower massing with street retreat and pixelated base' },
  { id: 'prompt-revit', label: 'Prompt → Revit', description: 'هوشمندترین مسیر: توصیف پروژه به فارسی یا انگلیسی بده — DAEDALUS کانسپت امتیازدهی‌شده تولید می‌کند و آن را در Revit 2026 می‌سازد' },
];

export function Design() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<DesignTab>('assistant');
  const [hasProvider, setHasProvider] = useState<boolean | null>(null);
  const [providerLabel, setProviderLabel] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await window.electronAPI.getSettings();
        const config = resolveProvider(settings as never);
        if (cancelled) return;
        setHasProvider(true);
        setProviderLabel(
          isBuiltinProvider(config)
            ? 'Kilo Gateway (keyless free tier) / ' + config.model
            : config.type + ' / ' + config.model
        );
      } catch {
        if (!cancelled) setHasProvider(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab]);

  const activeDesc = tabs.find((t) => t.id === activeTab)?.description;

  return (
    <div className="page">
      <div className="ws-glow !opacity-70" aria-hidden="true" />
      <div className="relative z-[1]">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-surface-900 mb-2">Design</h1>
        <p className="text-surface-500">AI-powered architectural design tools</p>
      </div>

      {/* Provider status banner — honest about configuration state */}
      {hasProvider === false && (
        <div className="mb-6 p-4 bg-warning/5 border border-warning/30 rounded-lg flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-surface-900">No AI provider configured</p>
            <p className="text-sm text-surface-500 mt-1">
              Brief Assistant works fully on the built-in deterministic engine (no provider needed). A provider only unlocks the optional AI narrative and deep image interpretation.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('/settings')}>
            Open Settings
          </Button>
        </div>
      )}

      {hasProvider === true && (
        <div className="mb-6 p-3 bg-success/5 border border-success/25 rounded-lg flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-success" />
          <span className="text-sm text-surface-600">
            Provider ready: <span className="font-medium text-surface-900">{providerLabel}</span>
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={
              'px-4 py-2 rounded-lg text-sm font-medium transition-colors ' +
              (activeTab === tab.id
                ? 'bg-primary-500 text-white'
                : 'bg-surface-100 text-surface-600 hover:bg-surface-200')
            }
          >
            {tab.label}
          </button>
        ))}
      </div>
      {activeDesc && <p className="text-xs text-surface-400 mb-6">{activeDesc}</p>}

      {/* Active tool */}
      {activeTab === 'assistant' && <BriefAssistant />}
      {activeTab === 'image-concept' && <ImageConcept />}
      {activeTab === 'revit' && <RevitDesignTool />}
      {activeTab === 'floor-plan' && <FloorPlanGenerator />}
      {activeTab === 'tenjin' && <TenjinDesignTool />}
      {activeTab === 'prompt-revit' && <PromptRevitTool />}

      {/* Explicitly not implemented — honest boundaries */}
      <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Floor Plan Generation</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-surface-600 mb-3">
              Deterministic schematic zoning plans per storey from the current brief analysis - live SVG + JSON export.
            </p>
            <button
              onClick={() => setActiveTab('floor-plan')}
              className="inline-block px-2 py-1 bg-success/10 text-success rounded text-xs font-medium hover:bg-success/20 transition-colors"
            >
              Live - open Floor Plan generator
            </button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cost Estimation</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-surface-600 mb-3">
              Order-of-magnitude costing is computed live inside Brief Assistant from area, type, and structure - no provider needed.
            </p>
            <button
              onClick={() => setActiveTab('assistant')}
              className="inline-block px-2 py-1 bg-success/10 text-success rounded text-xs font-medium hover:bg-success/20 transition-colors"
            >
              Live - try in Brief Assistant
            </button>
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}
