import { useCallback, useEffect, useRef, useState } from "react";
import {
  healthBatchProgress,
  notifyHealthSummariesChanged,
  startHealthBatch,
  stopHealthBatch,
  type HealthBatchProgress,
} from "../services/healthBatchService";
import { isBatchActive } from "../utils/healthBatchText";

export const BATCH_POLL_MS = 2000;

function errorText(error: unknown, fallback: string): string {
  const err = error as { status?: number; data?: { code?: string; message?: string } };
  if (err?.data?.code === "HEALTH_BATCH_RUNNING") {
    return "A check of all files is already running.";
  }
  if (err?.status === 401) {
    return "Your session ended. Sign in again to check files.";
  }
  if (err?.status === 403) {
    return "You don't have permission to check these files.";
  }
  return typeof err?.data?.message === "string" && err.data.message ? err.data.message : fallback;
}

export function useHealthBatch() {
  const [progress, setProgress] = useState<HealthBatchProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settled = useRef<string | null>(null);
  const active = isBatchActive(progress);

  const apply = useCallback((next: HealthBatchProgress | null) => {
    setProgress(next);
    const mark = next ? `${next.batchId}:${next.items.filter((item) => item.state === "DONE").length}` : null;
    if (mark !== settled.current) {
      if (settled.current !== null && mark !== null) {
        notifyHealthSummariesChanged();
      }
      settled.current = mark;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    healthBatchProgress()
      .then((next) => !cancelled && apply(next))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apply]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      healthBatchProgress().then(apply).catch(() => undefined);
    }, BATCH_POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, apply]);

  const start = useCallback(async (projectIds: string[], checks?: string[] | null) => {
    setError(null);
    try {
      apply(await startHealthBatch(projectIds, checks));
    } catch (failure) {
      setError(errorText(failure, "Couldn't start the check. Try again."));
    }
  }, [apply]);

  const stop = useCallback(async () => {
    setError(null);
    try {
      apply(await stopHealthBatch());
    } catch (failure) {
      setError(errorText(failure, "Couldn't stop the check. Try again."));
    }
  }, [apply]);

  return { progress, active, error, start, stop };
}
