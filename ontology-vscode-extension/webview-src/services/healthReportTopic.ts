export interface HealthProgressEvent {
  reportId: string;
  check: string;
  status: string;
}

export type HealthProgressListener = (event: HealthProgressEvent) => void;
export type HealthTopicSubscriber = (projectId: string, onMessage: (payload: any) => void) => () => void;

export const HEALTH_TOPIC_PREFIX = "/topic/health/";

const listeners = new Map<string, Set<HealthProgressListener>>();
const socketSubscriptions = new Map<string, () => void>();
let subscriber: HealthTopicSubscriber | null = null;

const safely = (fn: () => void) => {
  try {
    fn();
  } catch {
    return;
  }
};

const deliver = (projectId: string, payload: any) => {
  if (!payload || typeof payload.reportId !== "string") {
    return;
  }
  const event: HealthProgressEvent = { reportId: payload.reportId, check: String(payload.check ?? ""), status: String(payload.status ?? "") };
  Array.from(listeners.get(projectId) ?? []).forEach((listener) => safely(() => listener(event)));
};

const open = (projectId: string) => {
  if (!subscriber || socketSubscriptions.has(projectId)) {
    return;
  }
  try {
    socketSubscriptions.set(projectId, subscriber(projectId, (payload) => deliver(projectId, payload)));
  } catch (error) {
    console.warn("[healthReportTopic] Could not subscribe to health updates:", error);
  }
};

const close = (projectId: string) => {
  const unsubscribe = socketSubscriptions.get(projectId);
  socketSubscriptions.delete(projectId);
  if (unsubscribe) {
    safely(unsubscribe);
  }
};

export function attachHealthSocket(next: HealthTopicSubscriber): void {
  subscriber = next;
  socketSubscriptions.clear();
  listeners.forEach((_, projectId) => open(projectId));
}

export function detachHealthSocket(): void {
  subscriber = null;
  Array.from(socketSubscriptions.keys()).forEach(close);
}

export function subscribeHealthProgress(projectId: string, listener: HealthProgressListener): () => void {
  let current = listeners.get(projectId);
  if (!current) {
    current = new Set();
    listeners.set(projectId, current);
  }
  current.add(listener);
  open(projectId);
  return () => {
    const remaining = listeners.get(projectId);
    if (!remaining?.delete(listener) || remaining.size > 0) {
      return;
    }
    listeners.delete(projectId);
    close(projectId);
  };
}

export function resetHealthTopicState(): void {
  subscriber = null;
  listeners.clear();
  socketSubscriptions.clear();
}
