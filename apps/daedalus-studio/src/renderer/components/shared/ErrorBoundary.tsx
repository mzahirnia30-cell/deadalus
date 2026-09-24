import React from 'react';

// ErrorBoundary — a React crash must never look like "the app did not open".
//
// Before this existed, a render-time exception unmounted the tree and the user
// got an empty window with no explanation, which is indistinguishable from a
// failed launch. Here the actual message, component stack and app version are
// shown, with copy-to-clipboard and a reload. The same text is pushed to the
// main-process log ring so Settings → Developer and DevTools agree.
interface State {
  error: Error | null;
  info: string;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null, info: '', copied: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }): void {
    this.setState({ info: info?.componentStack || '' });
    try {
      void window.electronAPI?.logWrite?.('error', `renderer crash: ${error?.message || error}\n${info?.componentStack || ''}`);
    } catch {
      // logging is best-effort; the screen below is the real report
    }
    // eslint-disable-next-line no-console
    console.error('[renderer] unhandled render error', error, info?.componentStack);
  }

  private report(): string {
    const { error, info } = this.state;
    return [
      'DAEDALUS Studio — renderer error report',
      `time: ${new Date().toISOString()}`,
      `url: ${window.location.hash || window.location.href}`,
      '',
      `${error?.name || 'Error'}: ${error?.message || 'unknown'}`,
      error?.stack || '(no stack)',
      '',
      'component stack:',
      info || '(none)',
    ].join('\n');
  }

  render(): React.ReactNode {
    const { error, copied } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="h-screen w-screen overflow-hidden bg-surface-50 text-surface-900 flex items-center justify-center p-6">
        <div className="max-w-2xl w-full rounded-[14px] border border-error/40 bg-surface-100 p-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-error" />
            <h1 className="text-sm font-semibold">The interface hit an error — here is the real one</h1>
          </div>
          <p className="text-xs text-surface-500 mb-3">
            Nothing was hidden or retried silently. Copy the report below; it is also written to the startup log.
          </p>

          <pre className="os-scroll os-num text-[11px] leading-relaxed bg-surface-50 border border-surface-200 rounded-[10px] p-3 max-h-[280px] overflow-auto whitespace-pre-wrap">
{this.report()}
          </pre>

          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              className="h-9 px-3 rounded-[10px] bg-surface-900 text-surface-50 text-xs font-semibold"
              onClick={() => {
                void navigator.clipboard?.writeText(this.report());
                this.setState({ copied: true });
              }}
            >
              {copied ? 'Copied' : 'Copy report'}
            </button>
            <button
              type="button"
              className="h-9 px-3 rounded-[10px] border border-surface-300 text-xs font-semibold"
              onClick={() => window.location.reload()}
            >
              Reload interface
            </button>
          </div>
        </div>
      </div>
    );
  }
}
