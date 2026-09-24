import React from 'react';

// PowerSwitch — a toggle that looks like a physical power key: rounded track,
// sliding knob, glowing ring when ON, subtle red tint for dangerous switches.
// Transform/opacity animations only; reduced-motion handled in CSS.
export function PowerSwitch({
  on, onChange, danger = false, size = 'md', disabled = false, title,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  danger?: boolean;
  size?: 'sm' | 'md';
  disabled?: boolean;
  title?: string;
}) {
  const w = size === 'sm' ? 34 : 42;
  const h = size === 'sm' ? 20 : 24;
  const knob = h - 6;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={'power-switch relative rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ' +
        (on
          ? danger
            ? 'bg-error/85'
            : 'bg-primary-500'
          : 'bg-surface-300') +
        (disabled ? ' opacity-50 cursor-not-allowed' : ' cursor-pointer')}
      style={{ width: w, height: h }}
    >
      <span
        className="absolute top-[3px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out"
        style={{
          width: knob,
          height: knob,
          left: 3,
          transform: on ? `translateX(${w - knob - 6}px)` : 'translateX(0)',
        }}
      />
      {on && <span className={'power-glow absolute inset-0 rounded-full pointer-events-none ' + (danger ? 'power-glow-danger' : '')} />}
    </button>
  );
}
