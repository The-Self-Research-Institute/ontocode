import React, { useState } from 'react';

export type Spacing = 'fit' | 'spread';

const SAVED = 'ontocode.vowlSpacing';

const CHOICES: ReadonlyArray<{ value: Spacing; label: string; hint: string }> = [
  { value: 'fit', label: 'Fit screen', hint: 'Circles close together, the whole drawing on screen' },
  { value: 'spread', label: 'Spread out', hint: 'Wide gaps at a readable size; move around to see the rest' }
];

const saved = (): Spacing => {
  try { return localStorage.getItem(SAVED) === 'spread' ? 'spread' : 'fit'; } catch { return 'fit'; }
};

export function useSpacing() {
  const [spacing, setSpacing] = useState<Spacing>(saved);
  const choose = (next: Spacing) => {
    setSpacing(next);
    try { localStorage.setItem(SAVED, next); } catch { return; }
  };
  return [spacing, choose] as const;
}

interface Props {
  dark: boolean;
  spacing: Spacing;
  onChoose: (spacing: Spacing) => void;
}

export function SpacingChoice({ dark, spacing, onChoose }: Props) {
  const ink = dark ? '#e2e8f0' : '#1f2937';
  return (
    <div role="group" aria-label="Spacing" data-testid="vowl-spacing" style={{ position: 'absolute', left: 12, top: 56, zIndex: 5, display: 'flex', gap: 2, padding: 2, borderRadius: 8, background: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#374151' : '#d1d5db'}` }}>
      {CHOICES.map(choice => (
        <button key={choice.value} type="button" title={choice.hint} aria-pressed={spacing === choice.value} onClick={() => onChoose(choice.value)}
          style={{ all: 'unset', cursor: 'pointer', fontSize: 12, padding: '4px 10px', borderRadius: 6, color: spacing === choice.value ? '#ffffff' : ink, background: spacing === choice.value ? '#2563eb' : 'transparent' }}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}
