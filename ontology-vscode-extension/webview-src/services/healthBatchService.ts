import apiClient from "./apiClient";

export type HealthBatchState = "WAITING" | "RUNNING" | "STOPPING" | "STOPPED" | "FINISHED";
export type HealthBatchItemState = "WAITING" | "CHECKING" | "DONE" | "SKIPPED" | "FAILED";

export interface HealthBatchItem {
  projectId: string;
  state: HealthBatchItemState;
  reason: string | null;
}

export interface HealthBatchProgress {
  batchId: string;
  state: HealthBatchState;
  batchesAhead: number;
  items: HealthBatchItem[];
}

export const HEALTH_BATCH_MAX = 50;

const ROUTE = "/api/ontology/health-report/batch";

const toProgress = (raw: any): HealthBatchProgress | null => {
  const value = raw && typeof raw === "object" && "batchId" in raw ? raw : raw?.data;
  if (!value || typeof value.batchId !== "string") {
    return null;
  }
  const items = Array.isArray(value.items) ? value.items : [];
  return {
    batchId: value.batchId,
    state: value.state,
    batchesAhead: typeof value.batchesAhead === "number" ? value.batchesAhead : 0,
    items: items
      .filter((item: any) => item && typeof item.projectId === "string")
      .map((item: any) => ({ projectId: item.projectId, state: item.state, reason: item.reason ?? null })),
  };
};

export async function startHealthBatch(projectIds: string[], checks?: string[] | null): Promise<HealthBatchProgress | null> {
  return toProgress(await apiClient.post(ROUTE, checks ? { projectIds, checks } : { projectIds }));
}

export async function healthBatchChecks(): Promise<string[]> {
  const raw: any = await apiClient.get(`${ROUTE}/checks`, { _cb: Date.now() });
  const list = Array.isArray(raw?.checks) ? raw.checks : raw?.data?.checks;
  return Array.isArray(list) ? list.filter((code: unknown): code is string => typeof code === "string") : [];
}

export async function healthBatchProgress(): Promise<HealthBatchProgress | null> {
  return toProgress(await apiClient.get(ROUTE, { _cb: Date.now() }));
}

export async function stopHealthBatch(): Promise<HealthBatchProgress | null> {
  return toProgress(await apiClient.delete(ROUTE));
}

const listeners = new Set<() => void>();

export function notifyHealthSummariesChanged(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeHealthSummariesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
