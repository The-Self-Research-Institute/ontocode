import React, { useEffect, useRef, useState } from 'react';
import { count } from '../services/graphLoad';
import { OutlineRowView } from './OutlineRowView';
import type { Pins } from './pins';
import { columnOf, type Grid } from './treeLines';

interface Props {
  pins: Pins;
  grid: Grid;
  selected: number;
  onGo: (row: number) => void;
}

export function OutlinePins({ pins: { first, hidden, last, spare, under }, grid, selected, onGo }: Props) {
  const [listed, setListed] = useState(false);
  useEffect(() => {
    if (hidden.length === 0) setListed(false);
  }, [hidden.length]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!listed) return;
    const close = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setListed(false); };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [listed]);
  if (first.length + last.length === 0) return null;

  const lowest = last[last.length - 1] ?? first[first.length - 1];
  const pin = (row: typeof lowest) => (
    <OutlineRowView
      key={row.row} row={row} lines="" grid={grid} closed={false} selected={row.row === selected} matched={false}
      note={row === lowest && under?.parent === row.row ? `child ${count(under.ordinal)} of ${count(row.direct)}` : undefined}
    />
  );
  return (
    <div className="oc-pinned" ref={box} onKeyDown={e => { if (e.key === 'Escape') setListed(false); }}>
      <div className="oc-pins" data-testid="graph-outline-pins" style={{ paddingBottom: spare * grid.height }}>
        {first.map(pin)}
        {hidden.length > 0 && (
          <button
            type="button" className="oc-more" aria-expanded={listed} style={{ height: grid.height, paddingLeft: columnOf(grid, first.length) }}
            onClick={() => setListed(open => !open)}
          >
            ⋯ {count(hidden.length)} more levels above
          </button>
        )}
        {last.map(pin)}
      </div>
      {listed && hidden.length > 0 && (
        <div className="oc-parents" style={{ top: (first.length + 1) * grid.height }}>
          {hidden.map(row => (
            <button key={row.row} type="button" dir="auto" title={`${row.label}\n${row.id}`} onClick={() => { setListed(false); onGo(row.row); }}>{row.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
