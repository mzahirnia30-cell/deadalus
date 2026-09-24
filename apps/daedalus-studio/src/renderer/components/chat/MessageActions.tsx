import React, { useState } from 'react';

// MessageActions — the hover action strip on assistant messages: copy, TTS,
// regenerate. Small, fast, keyboard-reachable.
export function MessageActions({
  text, onRegenerate, onSpeak, speaking,
}: {
  text: string;
  onRegenerate?: () => void;
  onSpeak?: (t: string) => void;
  speaking?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard blocked — do not fake success */ }
  };
  return (
    <div className="msg-actions flex items-center gap-0.5 opacity-0 group-hover/msg:opacity-100 transition-opacity duration-150">
      <ActionBtn title="Copy (Ctrl+C on selection)" onClick={() => void copy()} label={copied ? '✓ copied' : '⧉ copy'} active={copied} />
      {onSpeak && <ActionBtn title={speaking ? 'Stop reading' : 'Read aloud'} onClick={() => onSpeak(text)} label={speaking ? '■' : '🔊'} />}
      {onRegenerate && <ActionBtn title="Regenerate this reply" onClick={onRegenerate} label="↻ redo" />}
    </div>
  );
}

function ActionBtn({ title, onClick, label, active }: { title: string; onClick: () => void; label: string; active?: boolean }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={'rounded-md px-1.5 py-0.5 text-[10px] border transition-colors ' +
        (active ? 'bg-success/10 text-success border-success/30' : 'bg-surface-100 text-surface-500 border-surface-200 hover:text-primary-600 hover:border-primary-300')}
    >
      {label}
    </button>
  );
}
