import {
  HEALTH_SEVERITIES,
  type HealthCheckResult,
  type HealthErrorKind,
  type HealthIssue,
  type HealthReportPage,
  type HealthSeverity,
} from "../services/healthReportTypes";
import { isSettledCheck } from "./healthReportLabels";

export interface HealthReportView {
  kind: "report";
  report: HealthReportPage;
  issues: HealthIssue[];
  nextCursor: string | null;
  code: string | null;
  stale: boolean;
  upToDate: boolean;
  loadingRows: boolean;
}

export type HealthView =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "notChecked" }
  | { kind: "waiting"; reason: "IMPORT" | "SAVED_COPY" | "DRAFT" | "EDITS"; retryAt: number | null }
  | { kind: "busy"; retryAt: number | null }
  | { kind: "error"; checks: HealthCheckResult[] }
  | HealthReportView
  | { kind: "expired" }
  | { kind: "unavailable" }
  | { kind: "noAccess" };

export type HealthTone = "neutral" | "busy" | "ok" | "warning" | "info" | "error";

export const isRunning = (page: HealthReportPage): boolean => page.status === "PENDING" || page.status === "RUNNING";

export function mergeIssues(current: HealthIssue[], next: HealthIssue[]): HealthIssue[] {
  const seen = new Set(current.map((issue) => issue.id));
  return [...current, ...next.filter((issue) => !seen.has(issue.id))];
}

export function pageToView(page: HealthReportPage, code: string | null, upToDate = false): HealthView {
  if (page.status === "FAILED") {
    return { kind: "error", checks: page.checks };
  }
  return {
    kind: "report",
    report: page,
    issues: isRunning(page) ? [] : page.issues,
    nextCursor: isRunning(page) ? null : page.nextCursor,
    code,
    stale: false,
    upToDate,
    loadingRows: false,
  };
}

export function errorToView(kind: HealthErrorKind, retryAt: number | null): HealthView {
  switch (kind) {
    case "IMPORT_NOT_READY":
      return { kind: "waiting", reason: "IMPORT", retryAt };
    case "SAVED_GRAPH_NOT_READY":
      return { kind: "waiting", reason: "SAVED_COPY", retryAt };
    case "DRAFT_NOT_READY":
      return { kind: "waiting", reason: "DRAFT", retryAt };
    case "EDITS_NOT_READY":
      return { kind: "waiting", reason: "EDITS", retryAt };
    case "BUSY":
      return { kind: "busy", retryAt };
    case "NOT_FOUND":
      return { kind: "expired" };
    case "SNAPSHOT_UNAVAILABLE":
      return { kind: "unavailable" };
    case "NO_ACCESS":
      return { kind: "noAccess" };
    default:
      return { kind: "error", checks: [] };
  }
}

export function severityCount(page: HealthReportPage, severity: HealthSeverity): number {
  return page.totalsBySeverity?.[severity]?.count ?? 0;
}

export function totalFound(page: HealthReportPage): number {
  if (page.status === "COMPLETE" && typeof page.totalIssues === "number") {
    return page.totalIssues;
  }
  return HEALTH_SEVERITIES.reduce((sum, severity) => sum + severityCount(page, severity), 0);
}

export function finishedChecks(page: { checks: HealthCheckResult[] }): number {
  return page.checks.filter(isSettledCheck).length;
}

export function isClean(page: HealthReportPage): boolean {
  return (
    page.status === "COMPLETE" &&
    page.checks.length > 0 &&
    finishedChecks(page) === page.checks.length &&
    totalFound(page) === 0
  );
}

export function buttonLabel(view: HealthView): string {
  switch (view.kind) {
    case "waiting":
      return view.reason === "IMPORT" ? "Health · waiting for import" : view.reason === "DRAFT" ? "Health · waiting for draft" : "Health · waiting for saved copy";
    case "busy":
      return "Health · server busy";
    case "starting":
      return "Health · checking…";
    case "error":
      return "Health · couldn't check";
    case "expired":
      return "Health · check again";
    case "report": {
      if (view.stale) {
        return "Health · out of date";
      }
      if (isRunning(view.report)) {
        return "Health · checking…";
      }
      if (view.report.status === "INCOMPLETE") {
        const total = totalFound(view.report);
        return total ? `Health · ${total} (partial)` : "Health · incomplete";
      }
      return isClean(view.report) ? "Health · no problems" : `Health · ${totalFound(view.report)}`;
    }
    default:
      return "Health";
  }
}

export function buttonTone(view: HealthView): HealthTone {
  switch (view.kind) {
    case "waiting":
    case "busy":
    case "starting":
      return "busy";
    case "error":
      return "error";
    case "report": {
      if (view.stale) {
        return "neutral";
      }
      if (isRunning(view.report)) {
        return "busy";
      }
      if (isClean(view.report)) {
        return "ok";
      }
      if (severityCount(view.report, "ERROR") > 0) {
        return "error";
      }
      return severityCount(view.report, "WARNING") > 0 ? "warning" : totalFound(view.report) > 0 ? "info" : "neutral";
    }
    default:
      return "neutral";
  }
}

export function formatCheckedAgo(checkedAt: string | null, now: number): string | null {
  if (!checkedAt) {
    return null;
  }
  const at = Date.parse(checkedAt);
  if (Number.isNaN(at)) {
    return null;
  }
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) {
    return "checked just now";
  }
  if (minutes < 60) {
    return `checked ${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `checked ${hours} h ago`;
  }
  return `checked ${new Date(at).toLocaleDateString()}`;
}

export function secondsUntil(retryAt: number | null, now: number): number | null {
  if (retryAt === null) {
    return null;
  }
  return Math.max(1, Math.ceil((retryAt - now) / 1000));
}
