import React, { useEffect, useRef, useState } from 'react';

export interface Found { id: string; label: string }

interface Props {
  dark: boolean;
  onFind: (text: string) => Promise<Found[]>;
  onPick: (id: string) => void;
}

const MOST_LISTED = 8;
const PAUSE_MS = 300;

export function bestFirst(found: Found[], text: string): Found[] {
  const wanted = text.trim().toLowerCase();
  const rank = ({ label }: Found) => {
    const name = label.toLowerCase();
    return name === wanted ? 0 : name.startsWith(wanted) ? 1 : 2;
  };
  return [...found].sort((a, b) => rank(a) - rank(b) || a.label.length - b.label.length).slice(0, MOST_LISTED);
}

export function FindClass({ dark, onFind, onPick }: Props) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const find = useRef(onFind);
  find.current = onFind;

  useEffect(() => {
    setFound(null);
    if (text.trim().length < 2) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void find.current(text.trim()).then(all => { if (current) setFound(bestFirst(all, text)); });
    }, PAUSE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [text]);

  const pick = ({ id }: Found) => {
    setText('');
    onPick(id);
  };
  const box = { color: dark ? '#e2e8f0' : '#1f2937', background: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#4b5563' : '#d1d5db'}`, borderRadius: 8 };

  return (
    <div data-testid="vowl-find" style={{ position: 'absolute', left: 12, top: 12, zIndex: 20, width: 300 }}>
      <input
        value={text}
        onChange={event => setText(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape') setText('');
          if (event.key === 'Enter' && found?.length) pick(found[0]);
        }}
        placeholder="Find a class to see its neighbours"
        aria-label="Find a class to see its neighbours"
        style={{ ...box, width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 14 }}
      />
      {found && (
        <div style={{ ...box, marginTop: 4, overflow: 'hidden' }}>
          {found.length === 0 && <div style={{ padding: '8px 10px', fontSize: 13 }}>No class has that name.</div>}
          {found.map(match => (
            <button key={match.id} type="button" onClick={() => pick(match)} style={{ all: 'unset', display: 'block', width: '100%', boxSizing: 'border-box', padding: '7px 10px', fontSize: 13, cursor: 'pointer' }}>
              {match.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
