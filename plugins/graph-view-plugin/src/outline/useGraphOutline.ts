import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { count } from '../services/graphLoad';
import { GraphRequests } from '../services/graphRequests';
import { subscribeToLiveEdits } from '../services/mutationRefresh';
import { graphApiBaseUrl, localStorage } from '../utils/hostStorage';
import { outlineApi } from './outlineApi';
import { NORMAL_ROW, OutlineStore } from './outlineStore';
import type { Kept } from './place';

type GraphScreen = 'outline' | 'drawing';

interface Visit { screen?: GraphScreen; kept?: Kept; isCut?: boolean }

interface Options {
  projectId: string;
  userId?: string;
  draft: boolean;
  offered: boolean;
  blocked: boolean;
  startWithDrawing: boolean;
  onTooLarge: () => void;
}

const MOST_VISITS = 30;
const ZOOM_STEP = 1.15;
const visits = new Map<string, Visit>();

function noteVisit(key: string, visit: Visit): void {
  const noted = { ...visits.get(key), ...visit };
  visits.delete(key);
  visits.set(key, noted);
  if (visits.size > MOST_VISITS) visits.delete([...visits.keys()][0]);
}

const nothingToWatch = () => () => undefined;

export function useGraphOutline({ projectId, userId = '', draft, offered, blocked, startWithDrawing, onTooLarge }: Options) {
  const place = `${graphApiBaseUrl()}|${userId}|${projectId}`;
  const key = `${place}|${draft}`;
  const offeredFor = useRef<string | null>(null);
  if (offered) offeredFor.current = key;
  const [picked, setPicked] = useState<{ place: string; screen: GraphScreen } | null>(null);
  const [refusedFor, setRefusedFor] = useState<string | null>(null);
  const onTooLargeRef = useRef(onTooLarge);
  onTooLargeRef.current = onTooLarge;
  const [fit, setFit] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);

  const returning = visits.get(place)?.screen;
  const screen = picked?.place === place ? picked.screen : returning ?? (startWithDrawing ? 'drawing' : 'outline');
  const available = offeredFor.current === key && refusedFor !== key;
  const shown = available && screen === 'outline' && !blocked;

  const show = useCallback((next: GraphScreen) => {
    noteVisit(place, { screen: next });
    setPicked({ place, screen: next });
  }, [place]);

  const store = useMemo(() => {
    if (!shown) return null;
    const requests = new GraphRequests(graphApiBaseUrl(), projectId, localStorage.getItem('authToken'), draft);
    const giveUp = () => {
      setRefusedFor(key);
      onTooLargeRef.current();
    };
    const kept = visits.get(key)?.kept ?? visits.get(`${place}|${!draft}`)?.kept;
    return new OutlineStore(outlineApi(requests), giveUp, kept ?? null);
  }, [shown, key, place, projectId, draft]);

  useEffect(() => {
    if (!store) return;
    store.open();
    return () => {
      noteVisit(key, { kept: store.close(), isCut: store.isCut });
      setFit(false);
    };
  }, [store, key]);

  useEffect(() => (store && !draft ? subscribeToLiveEdits(() => store.reload()) : undefined), [store, draft]);

  const label = useSyncExternalStore(store?.subscribe ?? nothingToWatch, () => {
    if (!store || store.info.total === 0) return '';
    const retired = store.info.retired?.classes ?? 0;
    const zoom = Math.round((store.rowHeight / NORMAL_ROW) * 100);
    return `${count(store.info.classes - retired)} classes${retired > 0 ? ' in use' : ''}${zoom === 100 ? '' : ` · zoom ${zoom}%`}`;
  });

  const toolbar = useMemo(() => (store ? {
    onZoomIn: () => store.zoom(ZOOM_STEP),
    onZoomOut: () => store.zoom(1 / ZOOM_STEP),
    onFit: () => setFit(open => !open),
    onExpandAll: () => store.openAll(),
    onCollapseAll: () => { void store.closeAll(); },
    onToggleSearch: () => findRef.current?.select(),
    statsLabel: label
  } : {}), [store, label]);

  const holdsAll = available && !(store ? store.isCut : visits.get(key)?.isCut);
  return { available, shown, holdsAll, returning, store, show, fit, setFit, findRef, toolbar };
}
