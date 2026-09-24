import React, { useState } from 'react';
import { useAgentStore } from '../stores/agentStore';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { Input } from '../components/shared/Input';
import { EmptyState, AgentIcon } from '../components/shared/EmptyState';
import { useToast } from '../components/shared/Toast';

export function Agents() {
  const { currentRun, isRunning, runHistory, startRun, cancelRun } = useAgentStore();
  const [goal, setGoal] = useState('');
  const startingRef = React.useRef(false);

  const handleStartRun = async () => {
    // Guard: Enter keydown + button click can both fire; never start twice.
    if (!goal.trim() || isRunning || startingRef.current) return;
    startingRef.current = true;
    setGoal('');
    try {
      await startRun(goal);
    } catch (err) {
      console.error('Agent run failed:', err);
    } finally {
      startingRef.current = false;
    }
  };

  const { toast } = useToast();

  const handleExport = async (content: string) => {
    try {
      const res = await window.electronAPI.exportSave({
        defaultFilename: 'daedalus-agent-result.md',
        content,
        kind: 'markdown',
      });
      toast.success(res.saved && res.path ? 'Exported to ' + res.path : 'Export saved');
    } catch (err) {
      toast.error('Export failed: ' + (err instanceof Error ? err.message : 'unknown error'));
    }
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-surface-900 mb-2">AI Agents</h1>
        <p className="text-surface-500">Run AI agents to analyze and generate architectural designs</p>
      </div>

      {/* Goal input */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>New Agent Run</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3">
            <div className="flex-1">
              <Input
                placeholder="Enter your goal, e.g., 'Design a 250m² contemporary villa'"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleStartRun()}
              />
            </div>
            <Button onClick={handleStartRun} disabled={isRunning || !goal.trim()}>
              {isRunning ? (
                <>
                  <div className="loading-spinner" />
                  Running...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Start Run
                </>
              )}
            </Button>
            {isRunning && (
              <Button variant="danger" onClick={cancelRun}>
                Cancel
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Current run */}
      {currentRun && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Current Run</CardTitle>
            <div className={`px-2 py-1 rounded text-xs font-medium ${
              currentRun.status === 'completed' ? 'bg-success/10 text-success' :
              currentRun.status === 'failed' ? 'bg-error/10 text-error' :
              currentRun.status === 'executing' ? 'exec-chip bg-primary-100 text-primary-600' :
              'bg-surface-100 text-surface-600'
            }`}>
              {currentRun.status}
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Goal */}
              <div>
                <p className="text-sm font-medium text-surface-700 mb-1">Goal</p>
                <p className="text-surface-900">{currentRun.goal}</p>
              </div>

              {/* Task graph */}
              {currentRun.plan.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-surface-700 mb-2">Task Graph</p>
                  <div className="space-y-2">
                    {currentRun.plan.map((task, index) => (
                      <div
                        key={task.id}
                        className={`flex items-center gap-3 p-2 rounded ${
                          index === currentRun.currentTaskIndex
                            ? 'bg-primary-50 border border-primary-200'
                            : task.status === 'completed'
                            ? 'bg-success/5'
                            : 'bg-surface-50'
                        }`}
                      >
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium ${
                          task.status === 'completed'
                            ? 'bg-success text-white'
                            : task.status === 'running'
                            ? 'bg-primary-500 text-white'
                            : task.status === 'failed'
                            ? 'bg-error text-white'
                            : 'bg-surface-200 text-surface-600'
                        }`}>
                          {task.status === 'completed' ? '✓' : task.status === 'running' ? <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : index + 1}
                        </div>
                        <span className={`text-sm ${
                          index === currentRun.currentTaskIndex ? 'font-medium text-primary-700' : 'text-surface-700'
                        }`}>
                          {task.name}
                        </span>
                        <span className="ml-auto text-xs text-surface-400">
                          {task.status === 'running' ? 'running…' : task.result || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Observations */}
              {currentRun.observations.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-surface-700 mb-2">Observations</p>
                  <div className="space-y-1">
                    {currentRun.observations.map((obs, index) => (
                      <div key={index} className="text-sm text-surface-600 p-2 bg-surface-50 rounded">
                        {obs}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Result */}
              {currentRun.result && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-medium text-surface-700">Result</p>
                    <Button size="sm" variant="secondary" onClick={() => handleExport(currentRun.result!)}>
                      Export
                    </Button>
                  </div>
                  <pre className="p-3 bg-success/5 border border-success/20 rounded-lg text-sm text-surface-700 whitespace-pre-wrap font-mono">
                    {currentRun.result}
                  </pre>
                  {currentRun.metadata?.model && (
                    <p className="text-xs text-surface-400 mt-2">
                      Engine: {currentRun.metadata.model} · {currentRun.metadata.duration ? currentRun.metadata.duration + 'ms' : ''}
                    </p>
                  )}
                </div>
              )}

              {/* Error */}
              {currentRun.error && (
                <div>
                  <p className="text-sm font-medium text-surface-700 mb-2">Error</p>
                  <div className="p-3 bg-error/5 border border-error/20 rounded-lg text-sm text-error">
                    {currentRun.error}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty state */}
      {!currentRun && !isRunning && (
        <EmptyState
          icon={<AgentIcon />}
          title="No active agent runs"
          description="Enter a goal above to start an AI agent run. The agent will plan and execute tasks to achieve your goal."
        />
      )}

      {/* Run history */}
      <div>
        <h2 className="text-lg font-semibold text-surface-900 mb-4">Run History</h2>
        {runHistory.length === 0 ? (
          <EmptyState
            icon={<AgentIcon />}
            title="No run history"
            description="Completed agent runs will appear here."
          />
        ) : (
          <div className="space-y-3">
            {runHistory.map((run) => (
              <Card key={run.id}>
                <CardContent>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-surface-900 truncate">{run.goal}</p>
                      <p className="text-xs text-surface-400 mt-0.5">
                        {new Date(run.completedAt || run.startedAt).toLocaleString()}
                        {run.metadata?.model ? ' - ' + run.metadata.model : ''}
                        {run.metadata?.duration ? ' - ' + run.metadata.duration + 'ms' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-1 rounded text-xs font-medium ${
                          run.status === 'completed' ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                        }`}
                      >
                        {run.status}
                      </span>
                      {run.result && (
                        <Button size="sm" variant="secondary" onClick={() => handleExport(run.result!)}>
                          Export
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
