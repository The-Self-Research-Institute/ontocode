import type { HealthErrorKind } from "../services/healthReportTypes";
import { VERIFY_GAP_MS } from "./healthReportReads";

export const HEALTH_LIMITS = { startRetries: 5, polls: 400, verifyGapMs: VERIFY_GAP_MS, defaultRetrySeconds: 5 };

export const RETRYABLE: HealthErrorKind[] = ["IMPORT_NOT_READY", "SAVED_GRAPH_NOT_READY", "DRAFT_NOT_READY", "EDITS_NOT_READY", "BUSY"];

export const clampSeconds = (seconds?: number | null): number =>
  Math.min(30, Math.max(2, seconds ?? HEALTH_LIMITS.defaultRetrySeconds));

export interface HealthMachine {
  setProject(projectId: string | null): void;
  lookup(): void;
  start(manual: boolean, checks?: string[] | null): void;
  stop(): void;
  refresh(reportId: string): void;
  showMore(): void;
  setCode(code: string | null): void;
  markStale(): void;
  verify(): void;
  isFresh(): boolean;
  dispose(): void;
}
