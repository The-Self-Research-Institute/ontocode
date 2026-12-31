import { createContext, useCallback, useMemo, useRef, useState } from 'react';
import type { OntologyEdge, OntologyNode } from '../types';
import { GraphDataFetchService, NO_OTHERS, type GraphOthers } from './GraphDataFetchService';
import { FULL_LOAD_LIMIT, GraphBranches, MOST_AROUND, MOST_AT_ONCE, THING, type BranchState, type Newcomer, type RelationGroup } from './graphBranches';
import { count, isAbort, type GraphLoadSummary } from './graphLoad';
import { GraphTooLargeError } from './graphRequests';

export interface GraphData { nodes: OntologyNode[]; edges: OntologyEdge[] }
export interface Reveal { visible?: Iterable<string>; expanded?: Iterable<string>; newcomers?: Newcomer[]; fresh?: boolean }

export interface BranchAccess {
  state: (id: string) => BranchState | undefined;
  more: (id: string) => void;
  search: (text: string) => Promise<string[] | null>;
  listHoldsAll?: boolean;
  refreshed?: number;
}

export const BranchContext = createContext<BranchAccess | null>(null);

interface Options {
  publish: (graph: GraphData, reveal: Reveal) => void;
  onSummary: (summary: GraphLoadSummary) => void;
  onMessage: (type: 'success' | 'error', message: string) => void;
  onTooLarge: () => void;
}

interface Live {
  scope: string;
  branches: GraphBranches;
  service: GraphDataFetchService;
  others: GraphOthers;
  othersReady: Promise<void>;
  controller: AbortController;
  asked: number;
  answered: number;
}

async function readOthers(live: Live): Promise<boolean> {
  const turn = ++live.asked;
  const others = await live.service.fetchOthers();
  if (turn < live.answered) return false;
  live.answered = turn;
  live.others = others;
  return true;
}

export function useBranchLoading(options: Options) {
  const liveRef = useRef<Live | null>(null);
  const openingRef = useRef<AbortController | null>(null);
  const createdRef = useRef<string[]>([]);
  const busyRef = useRef(new Set<string>());
  const refreshedRef = useRef(0);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const graphOf = (live: Live): GraphData =>
    live.branches.graph((rows, top) => live.service.buildGraph(rows, live.others, top));

  const show = useCallback((live: Live, reveal: Reveal = {}): GraphData | null => {
    if (liveRef.current !== live) return null;
    const graph = graphOf(live);
    optionsRef.current.publish(graph, { ...reveal, newcomers: live.branches.takeNewcomers() });
    optionsRef.current.onSummary({
      classesShown: live.branches.loaded, classesTotal: live.branches.total, onDemand: true, ...live.service.othersSummary
    });
    setVersion(v => v + 1);
    return graph;
  }, []);

  const attempt = useCallback(async <T,>(work: (live: Live) => Promise<T>): Promise<T | null> => {
    const live = liveRef.current;
    if (!live) return null;
    try {
      const result = await work(live);
      return liveRef.current === live ? result : null;
    } catch (error) {
      if (error instanceof GraphTooLargeError && liveRef.current === live) optionsRef.current.onTooLarge();
      else if (!isAbort(error) && liveRef.current === live) {
        optionsRef.current.onMessage('error', `${error instanceof Error ? error.message : 'The classes could not be loaded.'} Please try again.`);
      }
      return null;
    }
  }, []);

  const close = useCallback(() => {
    openingRef.current?.abort();
    openingRef.current = null;
    liveRef.current?.controller.abort();
    liveRef.current = null;
    createdRef.current = [];
    busyRef.current.clear();
    setBusy(new Set());
    setVersion(v => v + 1);
  }, []);

  const open = useCallback(async (apiBaseUrl: string, projectId: string, token: string | null, draft: boolean, signal: AbortSignal): Promise<boolean> => {
    close();
    const controller = new AbortController();
    openingRef.current = controller;
    const stop = () => controller.abort();
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop);
    try {
      const branches = new GraphBranches(apiBaseUrl, projectId, token, draft, controller.signal);
      try {
        await branches.open();
      } catch (error) {
        if (error instanceof GraphTooLargeError) return false;
        throw error;
      }
      controller.signal.throwIfAborted();
      if (branches.total <= FULL_LOAD_LIMIT) return false;
      const service = new GraphDataFetchService(apiBaseUrl, projectId, token, draft, controller.signal);
      const live: Live = { scope: `${projectId}|${draft}`, branches, service, others: NO_OTHERS, othersReady: Promise.resolve(), controller, asked: 0, answered: 0 };
      liveRef.current = live;
      show(live, { visible: [THING, ...branches.ids()], expanded: [THING, ...branches.opened()], fresh: true });
      live.othersReady = readOthers(live).then(isNewest => { if (isNewest) show(live); }).catch(() => undefined);
      return true;
    } finally {
      if (openingRef.current === controller) openingRef.current = null;
      signal.removeEventListener('abort', stop);
    }
  }, [close, show]);

  const refresh = useCallback(async (signal: AbortSignal): Promise<void> => {
    const live = liveRef.current;
    if (!live) return;
    await live.branches.refresh(createdRef.current, signal);
    if (signal.aborted) return;
    const before = live.service.othersSummary;
    live.service = live.service.again();
    try {
      await readOthers(live);
      if (signal.aborted) return;
    } catch (error) {
      if (signal.aborted) return;
      if (!isAbort(error)) live.service.othersSummary.failed.push(...before.failed);
    }
    refreshedRef.current++;
    show(live);
  }, [show]);

  const more = useCallback(async (id: string): Promise<void> => {
    if (busyRef.current.has(id)) return;
    busyRef.current.add(id);
    setBusy(new Set(busyRef.current));
    await attempt(async live => {
      const added = await live.branches.more(id);
      show(live, { visible: [id, ...added], expanded: [id] });
    });
    busyRef.current.delete(id);
    setBusy(new Set(busyRef.current));
  }, [attempt, show]);

  const below = useCallback((ids: string[], depth: number) => attempt(async live => {
    const { stopped } = await live.branches.below(ids, depth);
    if (stopped) optionsRef.current.onMessage('success', `Added about ${count(MOST_AT_ONCE)} classes and stopped there. Use the same button again to add more.`);
    return show(live);
  }), [attempt, show]);

  const openNext = useCallback((isStillWanted: () => boolean = () => true) => attempt(async live => {
    const added = await live.branches.openNext();
    show(live, isStillWanted() ? { visible: [THING, ...live.branches.ids()], expanded: [THING, ...live.branches.opened()] } : {});
    return added;
  }), [attempt, show]);

  const search = useCallback((text: string, reveal: boolean) => attempt(async live => {
    const { matches, truncated } = await live.branches.search(text);
    if (truncated) optionsRef.current.onMessage('success', `Showing the first ${matches.length} matches. Type more letters to narrow it down.`);
    const paths = reveal ? live.branches.pathsTo(matches) : [];
    const graph = show(live, reveal ? { visible: [...paths, ...matches], expanded: paths.filter(id => !matches.includes(id)) } : {});
    return graph && { graph, matches };
  }), [attempt, show]);

  const find = useCallback((ids: string[], reveal: boolean) => attempt(async live => {
    await live.othersReady;
    const { missing } = await live.branches.find(ids, false);
    const graph = show(live, reveal ? { visible: ids } : {});
    return graph && { graph, missing };
  }), [attempt, show]);

  const withDetails = useCallback(() => attempt(async live => {
    await live.othersReady;
    await live.branches.find(live.branches.mentioned(), false);
    return graphOf(live);
  }), [attempt]);

  const ensure = useCallback((id: string) => attempt(async live => {
    const isGone = !live.branches.state(id) && (await live.branches.find([id], true)).missing.includes(id);
    if (isGone) {
      show(live);
      optionsRef.current.onMessage('error', 'This class could not be found. It may have been deleted.');
      return null;
    }
    const path = live.branches.pathsTo([id]);
    return show(live, { visible: path, expanded: path.filter(step => step !== id) });
  }), [attempt, show]);

  const around = useCallback((id: string, isShown?: (id: string) => boolean) => attempt(async live => {
    const { branches } = live;
    const before = branches.loaded;
    if (!branches.state(id)) await branches.find([id], true);
    await branches.first(id, MOST_AROUND);
    await branches.find(branches.groupsOf(id).filter(group => !branches.state(group)), true);
    await branches.find(branches.relations(id).flatMap(group => group.targets).slice(0, MOST_AT_ONCE), false);
    const near = isShown ? branches.near(id) : [];
    if (isShown && branches.loaded === before && near.every(isShown)) return null;
    return show(live, { visible: near, expanded: isShown ? [id] : [] });
  }), [attempt, show]);

  const state = useCallback((id: string): BranchState | undefined => liveRef.current?.branches.state(id), []);
  const relations = useCallback((id: string): RelationGroup[] => liveRef.current?.branches.relations(id) ?? [], []);
  const created = useCallback((id: string) => { createdRef.current.push(id); }, []);
  const total = liveRef.current?.branches.total ?? 0;
  const active = liveRef.current !== null;
  const outlineFor = liveRef.current?.branches.hasOutline ? liveRef.current.scope : null;
  const isActive = useCallback(() => liveRef.current !== null, []);
  const hasMore = useCallback(() => liveRef.current?.branches.hasMore ?? false, []);

  const notes = useMemo(() => {
    const live = liveRef.current;
    if (!live) return undefined;
    const lines = new Map<string, string>();
    for (const id of [THING, ...live.branches.ids()]) {
      const branch = live.branches.state(id);
      if (busy.has(id)) lines.set(id, ' (loading…)');
      else if (branch && branch.shown < branch.total) {
        lines.set(id, branch.shown === 0 ? ` (+${count(branch.total)})` : ` (${count(branch.shown)} of ${count(branch.total)})`);
      }
    }
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, busy]);

  const access = useMemo<BranchAccess | null>(() => (active ? { state, more: id => { void more(id); }, search: async text => (await search(text, false))?.matches ?? null, refreshed: refreshedRef.current } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, version, state, more, search]);

  return { active, isActive, hasMore, outlineFor, total, notes, access, open, close, refresh, more, below, openNext, search, find, ensure, withDetails, around, state, relations, created };
}
