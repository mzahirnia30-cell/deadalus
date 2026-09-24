import React, { useEffect, useState } from 'react';
import { useAssistantStore } from '../../stores/assistantStore';
import { Card, CardHeader, CardTitle, CardContent } from '../shared/Card';
import {
  planBuilding, floorLabelOf, buildSvg, buildJson, downloadText,
  type StoreyPlan,
} from '../../services/floorPlanEngine';

const EXAMPLE = 'A two-storey private villa for a family of five on a 400 m2 urban lot. Open-plan living, home office, courtyard, 3 bedrooms, 2 bathrooms. Contemporary style with brick and concrete. Sustainable, good daylight.';

function slugify(t: string): string {
  return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'floor-plan';
}

export function FloorPlanGenerator() {
  const analysis = useAssistantStore((s) => s.currentRun?.analysis);
  const isAnalyzing = useAssistantStore((s) => s.isAnalyzing);
  const error = useAssistantStore((s) => s.error);
  const analyzeBrief = useAssistantStore((s) => s.analyzeBrief);
  const [plans, setPlans] = useState<StoreyPlan[]>([]);
  const [floorSel, setFloorSel] = useState(0);

  const floors = analysis ? Math.max(1, analysis.parsed.floors) : 1;

  useEffect(() => {
    if (!analysis) {
      setPlans([]);
      setFloorSel(0);
      return;
    }
    const gross = analysis.parsed.targetAreaM2;
    const perFloor = gross ? gross / floors : undefined;
    const computed = planBuilding(analysis.program.rooms, floors, { grossPerFloorM2: perFloor });
    setPlans(computed);
    setFloorSel((cur) => Math.min(cur, Math.max(0, computed.length - 1)));
  }, [analysis, floors]);

  const runExample = async () => {
    try {
      await analyzeBrief(EXAMPLE);
    } catch {
      // error surfaced through the store
    }
  };

  const current = plans.length > 0 ? plans[Math.min(floorSel, plans.length - 1)].plan : null;
  const planTitle = analysis ? analysis.meta.title : 'Floor plan';
  const slug = slugify(planTitle);

  const exportSvg = () => {
    if (!current) return;
    downloadText(slug + '-' + current.floorIndex + '.svg', buildSvg(current, planTitle + ' - ' + current.floorLabel), 'image/svg+xml');
  };
  const exportJson = () => {
    if (plans.length === 0) return;
    downloadText(slug + '-plans.json', JSON.stringify(buildJson(plans, planTitle), null, 2), 'application/json');
  };

  if (!analysis) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Floor Plan Generation</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-surface-600 mb-3">
            Deterministic schematic zoning plans (SVG + JSON export) generated from a spatial program - no AI provider needed.
          </p>
          {isAnalyzing ? (
            <p className="text-sm text-primary-600">Analyzing the example brief...</p>
          ) : (
            <button
              onClick={runExample}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors"
            >
              Analyze example villa brief
            </button>
          )}
          {error && <p className="text-sm text-error mt-3">{error}</p>}
          <p className="text-xs text-surface-400 mt-3">
            Or run the Brief Assistant first - its analysis feeds this generator automatically.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Floor Plan Generation</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-surface-500 mb-3">
            <span>
              Source: <span className="text-surface-800 font-medium">{analysis.meta.title}</span>
            </span>
            <span>{analysis.parsed.buildingType}</span>
            <span>{floors} storey{floors > 1 ? 's' : ''}</span>
            {analysis.parsed.targetAreaM2 ? <span>{analysis.parsed.targetAreaM2} m2 gross target</span> : null}
            <span>{analysis.program.rooms.length} room types in program</span>
          </div>
          {floors > 1 && (
            <div className="flex gap-2 mb-4">
              {plans.map((sp) => (
                <button
                  key={sp.floorIndex}
                  onClick={() => setFloorSel(sp.floorIndex)}
                  className={
                    'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ' +
                    (floorSel === sp.floorIndex
                      ? 'bg-primary-500 text-white'
                      : 'bg-surface-100 text-surface-600 hover:bg-surface-200')
                  }
                >
                  {floorLabelOf(sp.floorIndex)}
                </button>
              ))}
            </div>
          )}

          {current && (
            <div>
              <div className="rounded-xl border border-surface-200 overflow-hidden bg-surface-50">
                <div
                  className="w-full"
                  style={{ maxWidth: 720 }}
                  dangerouslySetInnerHTML={{ __html: buildSvg(current, planTitle + ' - ' + current.floorLabel) }}
                />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 text-sm">
                <div className="rounded-lg bg-surface-50 p-3">
                  <p className="text-xs text-surface-400 uppercase tracking-wide">Envelope</p>
                  <p className="text-surface-900 font-medium mt-0.5">
                    {current.envelopeW.toFixed(1)} x {current.envelopeD.toFixed(1)} m
                  </p>
                  <p className="text-xs text-surface-500">{(current.envelopeW * current.envelopeD).toFixed(0)} m2 gross</p>
                </div>
                <div className="rounded-lg bg-surface-50 p-3">
                  <p className="text-xs text-surface-400 uppercase tracking-wide">Rooms placed</p>
                  <p className="text-surface-900 font-medium mt-0.5">{current.rooms.length}</p>
                  <p className="text-xs text-surface-500">{current.placedM2.toFixed(1)} m2 net</p>
                </div>
                <div className="rounded-lg bg-surface-50 p-3">
                  <p className="text-xs text-surface-400 uppercase tracking-wide">Requested</p>
                  <p className="text-surface-900 font-medium mt-0.5">{current.requestedM2.toFixed(1)} m2</p>
                  <p className="text-xs text-surface-500">net program this floor</p>
                </div>
                <div className="rounded-lg bg-surface-50 p-3">
                  <p className="text-xs text-surface-400 uppercase tracking-wide">Utilization</p>
                  <p className="text-surface-900 font-medium mt-0.5">{current.utilization}%</p>
                  <p className="text-xs text-surface-500">of envelope filled</p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 mt-4">
            <button
              onClick={exportSvg}
              disabled={!current}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors disabled:opacity-40"
            >
              Export this floor (SVG)
            </button>
            <button
              onClick={exportJson}
              disabled={plans.length === 0}
              className="px-3 py-2 rounded-lg text-sm font-medium bg-surface-100 text-surface-700 hover:bg-surface-200 transition-colors disabled:opacity-40"
            >
              Export all floors (JSON)
            </button>
          </div>

          {current && current.notes.length > 0 && (
            <ul className="mt-4 text-xs text-surface-500 space-y-1">
              {current.notes.map((n, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-primary-500">-</span>
                  <span>{n}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-surface-400">
            Rooms are distributed across storeys from the balanced program; placement is deterministic. Send this program to
            Revit for a parametric massing from the &quot;Design in Revit&quot; tab.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
