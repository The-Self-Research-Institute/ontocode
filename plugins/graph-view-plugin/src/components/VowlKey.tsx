import React, { useState } from 'react';

interface Props {
  edges: ReadonlyArray<{ type: string }>;
  dark: boolean;
  ringed?: boolean;
  grouped?: boolean;
}

const CLOSED = 'ontocode.vowlKeyClosed';

const LINES = [
  { type: 'subClassOf', text: 'is a kind of: the triangle points to the broader class', colour: '', dash: '3 4' },
  { type: 'propertyRelation', text: 'a named relation between two classes', colour: '', dash: '' },
  { type: 'restriction', text: 'a rule: ∃ some, ∀ only, ≥ ≤ = how many', colour: '#d97706', dash: '7 3' },
  { type: 'equivalentClass', text: 'means the same as', colour: '#2563eb', dash: '' },
  { type: 'disjointWith', text: 'can never be both', colour: '#f97316', dash: '9 3 2 3' }
];

export function keyLines(edges: Props['edges']) {
  const present = new Set(edges.map(edge => edge.type));
  return LINES.filter(line => present.has(line.type));
}

const wasClosed = (): boolean => {
  try { return localStorage.getItem(CLOSED) === '1'; } catch { return false; }
};

export function VowlKey({ edges, dark, ringed, grouped }: Props) {
  const [closed, setClosed] = useState(wasClosed);
  const ink = dark ? '#e2e8f0' : '#1f2937';
  const toggle = () => {
    setClosed(!closed);
    try { localStorage.setItem(CLOSED, closed ? '0' : '1'); } catch { return; }
  };
  return (
    <div data-testid="vowl-key" style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 5, maxWidth: 300, padding: '6px 10px', borderRadius: 8, fontSize: 12, color: ink, background: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#374151' : '#d1d5db'}` }}>
      <button type="button" onClick={toggle} aria-expanded={!closed} style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }}>
        Key {closed ? '▸' : '▾'}
      </button>
      {!closed && (
        <div style={{ display: 'grid', gridTemplateColumns: '34px 1fr', gap: '4px 8px', marginTop: 6, alignItems: 'center' }}>
          {keyLines(edges).map(line => (
            <React.Fragment key={line.type}>
              <svg width="34" height="10" aria-hidden="true">
                <line x1="0" y1="5" x2="25" y2="5" stroke={line.colour || ink} strokeWidth="1.6" strokeDasharray={line.dash || undefined} />
                <path d="M24,1 L33,5 L24,9 Z" stroke={line.colour || ink} fill={line.type === 'subClassOf' ? 'none' : line.colour || ink} />
              </svg>
              <span>{line.text}</span>
            </React.Fragment>
          ))}
          <span />
          <span>{ringed
            ? 'Point at a circle to see its other lines.'
            : grouped ? 'The number is how many classes are linked to a group. Click it to see them.' : 'Bigger circle = more connections. Click one to see only its own.'}</span>
        </div>
      )}
    </div>
  );
}
