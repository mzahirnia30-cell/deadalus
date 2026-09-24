import React, { useState, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';

import { useToast } from '../components/shared/Toast';
import { validationGates, runValidationGates, ValidationFinding } from '../services/validationGates';

interface ValidationResult {
  score: number;
  findings: ValidationFinding[];
  durationMs: number;
}

export function Validation() {
  const { toast } = useToast();
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [running, setRunning] = useState(false);
  const [selectedGate, setSelectedGate] = useState<string | null>(null);

  const gates = validationGates();

  const handleRunAll = useCallback(async () => {
    setRunning(true);
    setResult(null);
    try {
      const res = runValidationGates();
      setResult(res);
      if (res.findings.filter((f) => f.severity === 'critical').length > 0) {
        toast.error('Validation complete: ' + res.findings.filter((f) => f.severity === 'critical').length + ' critical findings');
      } else {
        toast.success('Validation complete: score ' + res.score + '/100');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Validation failed');
    } finally {
      setRunning(false);
    }
  }, [toast]);

  const handleRunGate = useCallback(async (gateId: string) => {
    setRunning(true);
    setSelectedGate(gateId);
    try {
      const res = runValidationGates([gateId]);
      const finding = res.findings.find((f) => f.selector.includes(gateId));
      if (finding) {
        toast.info(gateId + ': ' + finding.detail);
      } else {
        toast.info(gateId + ' passed');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gate failed');
    } finally {
      setRunning(false);
      setSelectedGate(null);
    }
  }, [toast]);

  const severityClass = (severity: string) => {
    switch (severity) {
      case 'critical': return 'bg-error/10 text-error border-error/20';
      case 'warning': return 'bg-warning/5 border-warning/20 text-warning';
      default: return 'bg-surface-50 border-surface-200 text-surface-600';
    }
  };

  return (
    <div className="page">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-surface-900 mb-2">Validation</h1>
          <p className="text-surface-500">Run validation checks against the live DOM and agent team.</p>
        </div>
        <Button onClick={handleRunAll} loading={running}>
          Run all gates
        </Button>
      </div>

      {result ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Score: {result.score}/100</CardTitle>
              <span className="text-xs text-surface-400">{result.durationMs}ms</span>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <p className="text-sm">
                  Critical: {result.findings.filter((f) => f.severity === 'critical').length}
                  · Warnings: {result.findings.filter((f) => f.severity === 'warning').length}
                  · Info: {result.findings.filter((f) => f.severity === 'info').length}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Findings ({result.findings.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 max-h-96 overflow-y-auto scrollbar-thin">
                {result.findings.length === 0 ? (
                  <p className="text-sm text-surface-500">No findings — everything passed!</p>
                ) : (
                  result.findings.map((f, i) => (
                    <div
                      key={i}
                      className={`p-3 rounded border text-sm ${severityClass(f.severity)}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{f.title}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded uppercase ${f.severity === 'critical' ? 'bg-error text-white' : f.severity === 'warning' ? 'bg-warning text-white' : 'bg-surface-300 text-surface-700'}`}>
                          {f.severity}
                        </span>
                      </div>
                      <p className="text-xs mt-1 opacity-80">{f.detail}</p>
                      {f.fix && (
                        <p className="text-xs mt-1 opacity-70">Fix: {f.fix}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          {gates.map((gate) => (
            <Card key={gate.id}>
              <CardHeader>
                <CardTitle>{gate.label}</CardTitle>
                <span className="text-xs text-surface-400">{gate.source}</span>
              </CardHeader>
              <CardContent>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={selectedGate === gate.id && running}
                  onClick={() => handleRunGate(gate.id)}
                >
                  Run gate
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
