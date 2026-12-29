import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { OutlineRow } from './outlineApi';
import type { OutlineStore } from './outlineStore';

const REST_MS = 250;
const WHEEL_STEP = 0.002;

export function useOutlineScreen(store: OutlineStore, selectedId: string | null, tell: (row: OutlineRow) => void) {
  useSyncExternalStore(store.subscribe, () => store.version);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [paneWidth, setPaneWidth] = useState(0);
  const [toPick, setToPick] = useState(false);
  const { jumped, version, cursor } = store;

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || !root.current) return;
    const measure = () => {
      setWidth(root.current?.clientWidth ?? 0);
      setPaneWidth(box.clientWidth);
      store.resize(box.clientHeight);
    };
    const zoom = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      store.zoom(Math.exp(-event.deltaY * WHEEL_STEP), event.clientY - box.getBoundingClientRect().top);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root.current);
    observer.observe(box);
    box.addEventListener('wheel', zoom, { passive: false });
    return () => {
      observer.disconnect();
      box.removeEventListener('wheel', zoom);
    };
  }, [store]);

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = store.top * store.rowHeight;
  }, [store, jumped]);

  const told = useRef<string | null>(null);
  const onPick = useCallback((row: OutlineRow) => {
    told.current = row.id;
    tell(row);
  }, [tell]);

  const selectedBefore = useRef<string | null>(null);
  useEffect(() => {
    const before = selectedBefore.current;
    const isOurs = told.current === selectedId;
    selectedBefore.current = selectedId;
    told.current = null;
    if (selectedId && !isOurs && store.cursorId !== selectedId) void store.reveal({ id: selectedId });
    if (!selectedId && before && store.cursorId === before) store.pick(-1);
  }, [store, selectedId]);

  useEffect(() => {
    if (!toPick) return;
    const timer = setTimeout(() => {
      const row = store.rows.get(store.cursor);
      if (!row || store.seeking) return;
      setToPick(false);
      if (row.row > 0) onPick(row);
    }, REST_MS);
    return () => clearTimeout(timer);
  }, [store, toPick, version, cursor, onPick]);

  const handOver = useRef(() => {});
  handOver.current = () => {
    const row = toPick && !store.seeking ? store.rows.get(store.cursor) : undefined;
    if (row && row.row > 0) onPick(row);
  };
  useEffect(() => () => handOver.current(), [store]);

  const pickSoon = useCallback(() => setToPick(true), []);
  return { root, scroller, width, paneWidth, onPick, pickSoon };
}
