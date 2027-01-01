import { sessionStorage, storageKeys } from '../utils/hostStorage';
const GRAPH_CACHE_PREFIX = 'ontocode:graphView:';
const MUTATED_EVENT = 'ontology:mutated';
const COMMITTED_EVENT = 'ontocode:committed-change';
const CLASS_EVENTS = ['graph-view:class-created', 'graph-view:class-deleted'];
const CHANGE_EVENTS = [MUTATED_EVENT, COMMITTED_EVENT, ...CLASS_EVENTS];
const LIVE_EDIT_EVENTS = ['remoteEditReceived', 'ownEditReceived', 'collaborationReconnected'];

export function clearGraphSessionCache(projectId?: string): void {
  try {
    if (projectId) {
      sessionStorage.removeItem(`${GRAPH_CACHE_PREFIX}${projectId}`);
      sessionStorage.removeItem(`${GRAPH_CACHE_PREFIX}${projectId}:draft`);
      return;
    }
    storageKeys(sessionStorage)
      .filter((key) => key.startsWith(GRAPH_CACHE_PREFIX))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    return;
  }
}

export function installGraphCacheInvalidation(): () => void {
  const listener = (event: Event) => clearGraphSessionCache((event as CustomEvent)?.detail?.projectId);
  [MUTATED_EVENT, COMMITTED_EVENT].forEach((name) => window.addEventListener(name, listener));
  return () => [MUTATED_EVENT, COMMITTED_EVENT].forEach((name) => window.removeEventListener(name, listener));
}

function listen(names: string[], listener: () => void): () => void {
  names.forEach((name) => window.addEventListener(name, listener));
  return () => names.forEach((name) => window.removeEventListener(name, listener));
}

export function subscribeGraphRefresh(refresh: () => void, delayMs = 500): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = listen(CHANGE_EVENTS, () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      refresh();
    }, delayMs);
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
}

export function subscribeToLiveEdits(refresh: () => void, quietMs = 3000, longestMs = 15_000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since = 0;
  const stop = listen(LIVE_EDIT_EVENTS, () => {
    const now = Date.now();
    if (timer === undefined) since = now;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      refresh();
    }, Math.max(0, Math.min(quietMs, since + longestMs - now)));
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
}

export function announceGraphMutation(
  projectId: string,
  ops: Array<{ type: string; iri?: string }>,
  changeSetId: string | undefined,
  draft: boolean,
): void {
  try {
    window.dispatchEvent(new CustomEvent(MUTATED_EVENT, { detail: { projectId, ops: ops.map((op) => op.type) } }));
    window.dispatchEvent(
      new CustomEvent(COMMITTED_EVENT, {
        detail: {
          projectId,
          direction: 'APPLY',
          opId: changeSetId || `graph-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          changeSetId,
          entityIRIs: ops.map((op) => op.iri || '').filter(Boolean),
          opTypes: ops.map((op) => op.type),
          draft,
          at: Date.now(),
        },
      }),
    );
  } catch {
    return;
  }
}
