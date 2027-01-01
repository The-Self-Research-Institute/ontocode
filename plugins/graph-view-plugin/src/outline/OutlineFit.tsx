import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { count } from '../services/graphLoad';
import type { OutlineStore } from './outlineStore';
import { outlineColors } from './outlineStyles';
import { drawMarks, drawSheet, penFor, rowUnder, sheetOf, type Seen } from './overviewDrawing';

const REST_MS = 150;
const TIP_WIDTH = 440;
export const NARROW = 500;

interface Props {
  store: OutlineStore;
  dark: boolean;
  seen: Seen;
  onPick: (row: number) => void;
  onClose: () => void;
}

export function OutlineFit({ store, dark, seen, onPick, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const rowsCanvas = useRef<HTMLCanvasElement>(null);
  const marksCanvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [tip, setTip] = useState<{ x: number; y: number; row: number } | null>(null);
  const { shape, info, found, cursor } = store;
  const sheet = shape && size.width > 0 ? sheetOf(info.total, info.maxDepth, size.width, size.height) : null;

  useEffect(() => { void store.needShape(); }, [store]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  useLayoutEffect(() => {
    if (!box.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const measured = { width: Math.floor(contentRect.width), height: Math.floor(contentRect.height) };
      if (timer === undefined) setSize(measured);
      clearTimeout(timer);
      timer = setTimeout(() => setSize(measured), REST_MS);
    });
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const pen = sheet && rowsCanvas.current && penFor(rowsCanvas.current, size.width, size.height);
    if (pen) drawSheet(pen, shape!, info.tops, sheet, outlineColors(dark));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, info, size, dark]);

  useEffect(() => {
    const pen = sheet && marksCanvas.current && penFor(marksCanvas.current, size.width, size.height);
    if (pen) drawMarks(pen, sheet, seen, found?.rows ?? [], cursor, outlineColors(dark));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, info, size, dark, seen.first, seen.last, found, cursor]);

  const pointed = tip?.row ?? -1;
  useEffect(() => {
    if (pointed < 0) return;
    const timer = setTimeout(() => { void store.peek(pointed); }, REST_MS);
    return () => clearTimeout(timer);
  }, [store, pointed]);

  const rowAt = (event: React.MouseEvent) => {
    const area = event.currentTarget.getBoundingClientRect();
    return sheet ? rowUnder(sheet, event.clientX - area.left, event.clientY - area.top, found?.rows ?? []) : -1;
  };
  const row = tip && store.rows.get(tip.row);
  return (
    <div className="oc-fit" data-testid="graph-outline-fit">
      <header>
        <b>The whole list as a map</b>
        <span>
          {sheet && size.width < NARROW && 'The whole list at once, too small to read. Click a spot to read it in the list.'}
          {sheet && size.width >= NARROW
            && `All ${count(info.total)} rows of the list at once, too small to read here. Click a spot to read it in the list. Each column goes on in the next one. The color changes where a new top class starts, and orange marks a class that is listed again.`}
          {!sheet && 'Reading the whole ontology…'}
        </span>
        <button type="button" className="oc-back" onClick={onClose}>Back to the list (Esc)</button>
      </header>
      <div className="oc-sheet" ref={box}>
        <canvas
          ref={rowsCanvas} role="img" aria-label={`The whole list as a map, ${count(info.total)} rows`}
          onMouseMove={event => {
            const at = rowAt(event);
            setTip(at < 0 ? null : { x: event.clientX, y: event.clientY, row: at });
          }}
          onMouseLeave={() => setTip(null)}
          onClick={event => {
            const at = rowAt(event);
            if (at >= 0) onPick(at);
          }}
        />
        <canvas ref={marksCanvas} aria-hidden="true" />
      </div>
      {tip && (
        <div className="oc-tip" style={{ left: Math.max(8, Math.min(tip.x + 14, window.innerWidth - TIP_WIDTH)), top: Math.min(tip.y + 14, window.innerHeight - 64) }}>
          {row ? row.label : `Row ${count(tip.row + 1)}`}
          {row && <small>{store.rows.parentsOf(row).map(parent => parent.label).join(' › ')}</small>}
        </div>
      )}
    </div>
  );
}
