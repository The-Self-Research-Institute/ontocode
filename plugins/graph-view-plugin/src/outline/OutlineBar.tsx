import React, { useEffect, useState } from 'react';
import { count } from '../services/graphLoad';
import { OutlineHelp, OutlineTip } from './OutlineHelp';
import { reasonFor } from './matches';
import type { OutlineStore } from './outlineStore';
import { useOutlineHelp } from './useOutlineHelp';

const TYPING_MS = 300;

interface Props {
  store: OutlineStore;
  findRef: React.RefObject<HTMLInputElement | null>;
  onStep: (by: 1 | -1) => void;
  mayEdit: boolean;
}

function resultOf({ found, match, searching, seeksInUpdate }: OutlineStore): string {
  if (searching !== 'idle' || seeksInUpdate) return searching === 'failed' ? 'Search failed' : 'Searching…';
  if (!found) return '';
  if (found.matches === 0) return 'No class found';
  return match >= 0 ? `${count(match + 1)} of ${count(found.matches)}` : `${count(found.matches)} found, press Enter`;
}

export function OutlineBar({ store, findRef, onStep, mayEdit }: Props) {
  const [text, setText] = useState('');
  const { info, busy, found, match, said } = store;
  const help = useOutlineHelp();
  const label = match >= 0 ? store.rows.get(store.cursor)?.label : undefined;
  const reason = store.searching === 'failed' ? 'The search did not work. Press Enter to try again.' : found && !store.seeksInUpdate && reasonFor(found, match, label, store.text);

  useEffect(() => {
    const timer = setTimeout(() => { void store.search(text); }, text ? TYPING_MS : 0);
    return () => clearTimeout(timer);
  }, [store, text]);

  const step = (by: 1 | -1) => {
    void store.search(text);
    onStep(by);
  };

  return (<>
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
        <span className="oc-count" role="status" data-testid="graph-outline-found">
          {text.trim() && resultOf(store)}{text.trim() && label && <span className="oc-unseen">, {label}</span>}
        </span>
        <button type="button" className="oc-small" title="Previous match (Shift+Enter)" disabled={!found?.matches} onClick={() => step(-1)}>↑</button>
        <button type="button" className="oc-small" title="Next match (Enter)" disabled={!found?.matches} onClick={() => step(1)}>↓</button>
      </div>
      {(said || (busy && info.total > 0)) && <span className={said ? 'oc-said' : 'oc-count oc-busy'} role="status" data-testid="graph-outline-said">{said || 'Updating the list…'}</span>}
      <div className="oc-ask">
        <button
          type="button" className="oc-small" title="How to use this list" aria-label="How to use this list" aria-expanded={help.open}
          data-testid="graph-outline-help-button" onClick={help.toggle}
        >?</button>
        {help.open && <OutlineHelp mayEdit={mayEdit} onClose={help.close} />}
      </div>
    </div>
    {text.trim() && reason && <div className="oc-why" role="status" data-testid="graph-outline-why">{reason}</div>}
    {help.tip && info.classes > 0 && <OutlineTip classes={info.classes} declared={info.declared} onMore={help.toggle} onClose={help.closeTip} />}
  </>);
}
