import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ThemeProvider } from './theme/ThemeProvider';
import './styles/globals.css';
// The v1.6 shell layer: title bar, rail, cards, tiles, palette, and the density
// rules that `data-density` was previously written for but never consumed.
import './styles/shell.css';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, fontFamily: 'system-ui, sans-serif', maxWidth: 640, margin: '0 auto' }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ color: '#666', marginBottom: 16 }}>
            The interface hit an unexpected error. Your data is safe on disk.
          </p>
          <pre
            style={{
              background: '#f5f5f7',
              padding: 12,
              borderRadius: 8,
              fontSize: 12,
              overflow: 'auto',
              maxHeight: 240,
              whiteSpace: 'pre-wrap',
            }}
          >
            {this.state.error.message}
          </pre>
          <button
            onClick={() => {
              this.setState({ error: null });
              window.location.hash = '#/';
              window.location.reload();
            }}
            style={{
              marginTop: 16,
              padding: '8px 16px',
              background: '#0071e3',
              color: 'white',
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
            }}
          >
            Back to Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Browser preview has no Electron bridge: provide inert stubs so the whole UI
// still renders (honest no-op states) instead of white-screening on any click.
if (typeof window !== 'undefined' && !window.electronAPI) {
  const reject = () => Promise.reject(new Error('Electron bridge unavailable in browser preview'));
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    bridgeAvailable: false,
    getSettings: () => Promise.resolve({}),
    saveSettings: () => Promise.resolve({ success: false }),
    listProjects: () => Promise.resolve([]),
    createProject: reject,
    getProject: () => Promise.resolve(null),
    updateProject: () => Promise.resolve(null),
    deleteProject: reject,
    uploadFile: reject,
    aiChat: reject,
    aiTestConnection: reject,
    testIntegration: reject,
    callMCP: reject,
    listMCPTools: () => Promise.resolve([]),
    runAgent: reject,
    getAgentStatus: reject,
    exportSave: reject,
    revealInFolder: reject,
    getSystemInfo: reject,
    openExternal: reject,
    detectOpencodeAccount: () => Promise.resolve({ found: false, error: 'OpenCode detection requires the desktop app (Electron).' }),
  };
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </ThemeProvider>
  </React.StrictMode>
);
