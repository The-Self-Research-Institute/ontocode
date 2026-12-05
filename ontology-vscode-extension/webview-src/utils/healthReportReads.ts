import { classifyHealthError, readHealthReport } from "../services/healthReportService";
import type { HealthSeverity, HealthTarget } from "../services/healthReportTypes";
import { isRunning, mergeIssues, type HealthReportView, type HealthView } from "./healthReportState";

export const VERIFY_GAP_MS = 15000;

export interface HealthReadContext {
  projectId(): string | null;
  view(): HealthView;
  gen(): number;
  live(gen: number): boolean;
  set(view: HealthView): void;
  markStale(): void;
  fail(gen: number, error: unknown, soft: boolean): void;
  now(): number;
  scope: HealthTarget;
}

export interface HealthReads {
  readPage(cursor: string | null, severity: HealthSeverity | null, append: boolean): void;
  verify(): void;
  stop(): void;
  reset(): void;
}

const readable = (view: HealthView): view is HealthReportView =>
  view.kind === "report" && !view.stale && !isRunning(view.report);

export function createHealthReads(ctx: HealthReadContext): HealthReads {
  let inFlight: string | null = null;
  let lastVerify = Number.NEGATIVE_INFINITY;
  let verifyTimer: ReturnType<typeof setTimeout> | null = null;

  const current = (reportId: string): HealthReportView | null => {
    const view = ctx.view();
    return view.kind === "report" && view.report.reportId === reportId ? view : null;
  };

  const stop = () => {
    if (verifyTimer) {
      clearTimeout(verifyTimer);
    }
    verifyTimer = null;
  };

  const readPage = (cursor: string | null, severity: HealthSeverity | null, append: boolean) => {
    const view = ctx.view();
    const projectId = ctx.projectId();
    if (!readable(view) || !projectId) {
      return;
    }
    const { reportId, revision } = view.report;
    const key = `${reportId}|${severity ?? ""}|${cursor ?? ""}`;
    if (inFlight === key) {
      return;
    }
    inFlight = key;
    const g = ctx.gen();
    if (!append) {
      ctx.set({ ...view, severity, issues: [], nextCursor: null, loadingRows: true, upToDate: false });
    }
    readHealthReport(projectId, reportId, { cursor, severity, scope: ctx.scope })
      .then((page) => {
        const shown = current(reportId);
        if (!ctx.live(g) || !shown || shown.stale || shown.severity !== severity) {
          return;
        }
        if (page.revision !== revision) {
          ctx.markStale();
          return;
        }
        const issues = append ? mergeIssues(shown.issues, page.issues) : page.issues;
        ctx.set({ ...shown, issues, nextCursor: page.nextCursor, loadingRows: false });
      })
      .catch((error) => ctx.fail(g, error, true))
      .finally(() => {
        if (inFlight === key) {
          inFlight = null;
        }
      });
  };

  const verify = () => {
    const view = ctx.view();
    const projectId = ctx.projectId();
    if (!readable(view) || !projectId) {
      return;
    }
    const wait = lastVerify + VERIFY_GAP_MS - ctx.now();
    if (wait > 0) {
      if (!verifyTimer) {
        verifyTimer = setTimeout(() => {
          verifyTimer = null;
          verify();
        }, wait);
      }
      return;
    }
    lastVerify = ctx.now();
    const g = ctx.gen();
    const { reportId, revision } = view.report;
    readHealthReport(projectId, reportId, { severity: view.severity, scope: ctx.scope })
      .then((page) => {
        if (ctx.live(g) && current(reportId) && page.revision !== revision) {
          ctx.markStale();
        }
      })
      .catch((error) => {
        if (classifyHealthError(error).kind !== "FAILED") {
          ctx.fail(g, error, true);
        }
      });
  };

  return {
    readPage,
    verify,
    stop,
    reset() {
      stop();
      inFlight = null;
      lastVerify = Number.NEGATIVE_INFINITY;
    },
  };
}
