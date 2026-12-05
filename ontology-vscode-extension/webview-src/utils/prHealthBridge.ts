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

export interface PrNewProblems {
  total: number;
  errors: number;
}

const NONE: PrNewProblems = { total: 0, errors: 0 };
const newProblems = new Map<string, PrNewProblems>();
const listeners = new Set<() => void>();

export function setPrNewProblems(prId: string, problems: PrNewProblems | null): void {
  const current = newProblems.get(prId) ?? null;
  if (current === problems || (current && problems && current.total === problems.total && current.errors === problems.errors)) {
    return;
  }
  if (problems === null) {
    newProblems.delete(prId);
  } else {
    newProblems.set(prId, problems);
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function usePrNewProblems(prId: string): PrNewProblems {
  return useSyncExternalStore(subscribe, () => newProblems.get(prId) ?? NONE, () => NONE);
}
