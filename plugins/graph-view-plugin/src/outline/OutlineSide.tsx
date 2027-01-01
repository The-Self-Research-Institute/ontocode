import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { count } from '../services/graphLoad';
import type { OutlinePage, OutlineTop } from './outlineApi';
import type { OutlineStore } from './outlineStore';
import { outlineColors } from './outlineStyles';
import { drawStrip, penFor, type Seen } from './overviewDrawing';

const STRIP_WIDTH = 189;
const HEAD = 30;
const SMALLEST_MARK = 7;

export function OutlineStrip({ store, dark, seen }: { store: OutlineStore; dark: boolean; seen: Seen }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [height, setHeight] = useState(0);
  const { shape, info } = store;

  useEffect(() => { void store.needShape(); }, [store]);

  useLayoutEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setHeight(Math.max(0, Math.floor(entry.contentRect.height) - HEAD - 6)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shape || height === 0 || !canvas.current) return;
    const pen = penFor(canvas.current, STRIP_WIDTH, height);
    if (pen) drawStrip(pen, shape, info.tops, info.maxDepth, STRIP_WIDTH, height, outlineColors(dark));
  }, [shape, info, height, dark]);

  const move = (event: React.PointerEvent) => {
    if (event.buttons !== 1 || !canvas.current) return;
    const share = (event.clientY - canvas.current.getBoundingClientRect().top) / height;
    store.goTo(Math.max(0, Math.min(info.total - 1, Math.floor(share * info.total))), 0.5);
  };
  return (
    <div
      className="oc-strip" ref={box} data-testid="graph-outline-strip" title="The whole ontology. Click or drag to move."
      onPointerDown={event => {
        if (!canvas.current || event.clientY < canvas.current.getBoundingClientRect().top) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }}
    >
      <h3>Where you are</h3>
      {height > 0 && (
        <div
          className="oc-here"
          style={{
            top: HEAD + Math.min(height - SMALLEST_MARK, (seen.first / info.total) * height),
            height: Math.max(SMALLEST_MARK, ((seen.last - seen.first) / info.total) * height)
          }}
        />
      )}
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}

interface TopsProps { tops: OutlineTop[]; total: number; current: number; retired: OutlinePage['retired']; onGo: (row: number) => void }

export const OutlineTops = memo(function OutlineTops({ tops, total, current, retired, onGo }: TopsProps) {
  const list = useRef<HTMLDivElement>(null);
  const most = tops.reduce((largest, top) => Math.max(largest, top.rows), 1);

  useEffect(() => {
    const box = list.current;
    const item = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !item) return;
    const y = item.offsetTop - box.offsetTop;
    if (y < box.scrollTop) box.scrollTop = y;
    else if (y + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = y + item.offsetHeight - box.clientHeight;
  }, [current]);

  return (
    <div className="oc-tops" data-testid="graph-outline-tops">
      <h3>Top-level classes · {count(total)}</h3>
      <div className="oc-list" ref={list}>
        {tops.map(top => (
          <button key={top.row} type="button" className="oc-top" aria-current={top.row === current} title={`${top.label}\n${top.id}`} onClick={() => onGo(top.row)}>
            <span dir="auto">{top.label}</span>
            <span>{top.count > 0 ? count(top.count) : ''}</span>
            <i style={{ width: `${Math.max(1, (top.rows / most) * 94)}%` }} />
          </button>
        ))}
        {total > tops.length && <p className="oc-note">The first {count(tops.length)} are listed here. Scroll or search to see the others.</p>}
      </div>
      {retired && retired.tops > 0 && total > 0 && (
        <button type="button" className="oc-old" data-testid="graph-outline-retired" aria-current={current === retired.from} title="Retired classes are kept so that old links still work" onClick={() => onGo(retired.from)}>
          {retired.tops === 1 ? '1 retired class is' : `${count(retired.tops)} retired classes are`} at the end of the list
        </button>
      )}
    </div>
  );
});
