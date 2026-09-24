import React, { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { EmptyState } from '../components/shared/EmptyState';

function BlenderTestButton() {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ connected: boolean; latency: number; error?: string } | null>(null);

  const handleTest = async () => {
    setTesting(true);
    setResult(null);
    try {
      const res = await window.electronAPI.testIntegration('blender', 9876);
      setResult(res);
    } catch (err) {
      setResult({ connected: false, latency: 0, error: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2">
        <span className={`w-2 h-2 rounded-full ${result?.connected ? 'bg-success' : 'bg-surface-300'}`} />
        <span className="text-sm text-surface-500">
          {result === null ? 'Disconnected' : result.connected ? 'Connected (' + result.latency + 'ms)' : 'Not reachable'}
        </span>
      </div>
      <Button variant="secondary" size="sm" loading={testing} onClick={handleTest}>
        Test Connection
      </Button>
      {result && !result.connected && (
        <span className="text-xs text-error max-w-[220px] truncate" title={result.error}>
          {result.error}
        </span>
      )}
    </div>
  );
}

export function Workspace3D() {
  return (
    <div className="page">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-surface-900 mb-2">3D Workspace</h1>
        <p className="text-surface-500">Connect to Blender for 3D modeling and rendering</p>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Blender Connection</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-surface-200 rounded-lg flex items-center justify-center">
                <span>🧊</span>
              </div>
              <div>
                <p className="font-medium text-surface-900">Blender MCP Server</p>
                <p className="text-sm text-surface-500">Port 9876</p>
              </div>
            </div>
            <BlenderTestButton />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle>Scene</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-surface-500">No scene loaded</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Objects</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-surface-500">0 objects</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Materials</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-surface-500">0 materials</p>
          </CardContent>
        </Card>
      </div>

      <EmptyState
        title="No 3D workspace active"
        description="Connect to Blender to start working with 3D models. Open Blender with the DAEDALUS MCP addon enabled."
      />
    </div>
  );
}
