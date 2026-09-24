import React, { useState } from 'react';

// CodeBlock — fenced code rendering with a per-block copy button and light
// token highlighting for the languages the chat actually produces
// (json / js / ts / py / bash / rvt snippets). Regex-based, zero deps.
export function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard unavailable — no fake success */ }
  };
  return (
    <div className="relative group/code my-1.5 rounded-xl border border-surface-200 bg-surface-100 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1 border-b border-surface-200 bg-surface-50/70">
        <span className="text-[10px] font-mono uppercase tracking-wide text-surface-400">{lang || 'code'}</span>
        <button onClick={() => void copy()}
          className={'text-[10px] rounded px-1.5 py-0.5 border transition-colors ' +
            (copied ? 'text-success border-success/30 bg-success/10' : 'text-surface-500 border-surface-200 hover:text-primary-600 hover:border-primary-300')}>
          {copied ? '✓ copied' : '⧉ copy'}
        </button>
      </div>
      <pre className="px-3 py-2 overflow-x-auto text-[12px] leading-relaxed font-mono text-surface-800">
        <code dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} />
      </pre>
    </div>
  );
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const KEYWORDS = /\b(const|let|var|function|return|if|else|for|while|import|export|from|default|class|extends|new|await|async|try|catch|throw|typeof|interface|type|def|self|None|True|False|print|require|module|public|private|void|int|string|bool)\b/g;

function highlight(code: string, lang?: string): string {
  const l = (lang || '').toLowerCase();
  // JSON gets the richest treatment (tool args are JSON).
  if (l === 'json' || /^\s*[{[]/.test(code)) {
    return esc(code)
      .replace(/&quot;([^&]*?)&quot;(\s*:)/g, '<span class="text-primary-600">&quot;$1&quot;</span>$2')
      .replace(/:\s*&quot;([^&]*?)&quot;/g, ': <span class="text-success">&quot;$1&quot;</span>')
      .replace(/\b(true|false|null)\b/g, '<span class="text-[#a34770]">$1</span>')
      .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="text-[#8a6d3b]">$1</span>');
  }
  let out = esc(code);
  if (l === 'bash' || l === 'sh' || l === 'shell') {
    out = out.replace(/^(\$|#)\s?(.*)$/gm, '<span class="text-surface-400">$1 $2</span>');
    out = out.replace(/(^|\s)(--?[a-zA-Z-]+)/g, '$1<span class="text-primary-600">$2</span>');
  } else {
    out = out.replace(/(&quot;|")([^"\n]*?)\1/g, '<span class="text-success">$1$2$1</span>');
    out = out.replace(/(^|\s)(\/\/|#)[^\n]*/g, (m) => '<span class="text-surface-400">' + m + '</span>');
    out = out.replace(KEYWORDS, '<span class="text-primary-600 font-medium">$1</span>');
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="text-[#8a6d3b]">$1</span>');
  }
  return out;
}
