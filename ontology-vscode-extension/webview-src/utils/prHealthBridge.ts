import { useSyncExternalStore } from "react";

const OPEN_PR_HEALTH = "ontocode:open-pr-health";

export interface PrHealthRequest {
  projectId: string;
  prId: string;
  version: string;
  open: boolean;
}

export function prHealthVersion(pr: { snapshotKey?: string; submittedChangeIds?: string[]; changeCount: number }): string {
  return [pr.snapshotKey ?? "", pr.changeCount, ...(pr.submittedChangeIds ?? [])].join("|");
}

export function openPrHealth(request: PrHealthRequest): void {
  window.dispatchEvent(new CustomEvent<PrHealthRequest>(OPEN_PR_HEALTH, { detail: request }));
}

export function subscribeOpenPrHealth(listener: (request: PrHealthRequest) => void): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<PrHealthRequest>).detail;
    if (detail && typeof detail.projectId === "string" && typeof detail.prId === "string" && typeof detail.version === "string") {
      listener(detail);
    }
  };
  window.addEventListener(OPEN_PR_HEALTH, handler);
  return () => window.removeEventListener(OPEN_PR_HEALTH, handler);
}

const newErrors = new Map<string, number>();
const listeners = new Set<() => void>();

export function setPrNewErrors(prId: string, count: number | null): void {
  if ((newErrors.get(prId) ?? null) === count) {
    return;
  }
  if (count === null) {
    newErrors.delete(prId);
  } else {
    newErrors.set(prId, count);
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function usePrNewErrors(prId: string): number {
  return useSyncExternalStore(subscribe, () => newErrors.get(prId) ?? 0, () => 0);
}
