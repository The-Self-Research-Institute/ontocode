import React, { useEffect, useState } from 'react';
import { count } from '../services/graphLoad';
import { nothingFound } from '../services/useUnloadedSearch';
import type { OutlineStore } from './outlineStore';

const TYPING_MS = 300;

interface Props {
  store: OutlineStore;
  findRef: React.RefObject<HTMLInputElement | null>;
  onStep: (by: 1 | -1) => void;
}

function resultOf({ found, match, searching }: OutlineStore): string {
  if (searching !== 'idle') return nothingFound(searching, '');
  if (!found) return '';
  if (found.matches === 0) return 'No class found';
  return match >= 0 ? `${count(match + 1)} of ${count(found.matches)}` : `${count(found.matches)} found`;
}

export function OutlineBar({ store, findRef, onStep }: Props) {
  const [text, setText] = useState('');
  const { info, busy, found } = store;

  useEffect(() => {
    const timer = setTimeout(() => { void store.search(text); }, text ? TYPING_MS : 0);
    return () => clearTimeout(timer);
  }, [store, text]);

  const step = (by: 1 | -1) => {
    void store.search(text);
    onStep(by);
  };

  return (
    <div className="oc-bar">
      <div className="oc-find" role="search">
        <input
          ref={findRef} type="search" value={text} placeholder="Find a class…" aria-label="Find a class" data-testid="graph-outline-find"
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') step(event.shiftKey ? -1 : 1);
            if (event.key === 'Escape') setText('');
          }}
        />
        <span className="oc-count" role="status" data-testid="graph-outline-found">{text.trim() && resultOf(store)}</span>
        <button type="button" className="oc-small" title="Previous match (Shift+Enter)" disabled={!found?.matches} onClick={() => step(-1)}>↑</button>
        <button type="button" className="oc-small" title="Next match (Enter)" disabled={!found?.matches} onClick={() => step(1)}>↓</button>
      </div>
      {busy && info.total > 0 && <span className="oc-count" role="status">Updating…</span>}
    </div>
  );
}
