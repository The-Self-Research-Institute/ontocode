import { classifyHealthError, latestHealthReport, readHealthReport, startHealthReport, stopHealthReport } from "../services/healthReportService";
import type { HealthReportPage, HealthTarget } from "../services/healthReportTypes";
import { clampSeconds, HEALTH_LIMITS, RETRYABLE, type HealthMachine } from "./healthMachineParts";
import { createHealthReads } from "./healthReportReads";
import { errorToView, isRunning, pageToView, type HealthView } from "./healthReportState";

export { HEALTH_LIMITS, type HealthMachine } from "./healthMachineParts";

export function createHealthMachine(
  onChange: (view: HealthView) => void,
  now: () => number = Date.now,
  scope: HealthTarget = "SAVED",
): HealthMachine {
  let projectId: string | null = null;
  let view: HealthView = { kind: "idle" };
  let gen = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let looking = false;
  let nextReadAt = 0;
  let polling: { g: number; page: HealthReportPage; count: number } | null = null;

  const set = (next: HealthView) => {
    view = next;
    onChange(next);
  };
  const live = (g: number) => g === gen && projectId !== null;
  const reads = createHealthReads({
    projectId: () => projectId,
    view: () => view,
    gen: () => gen,
    live,
    set: (next) => set(next),
    markStale: () => markStale(),
    fail: (g, error, soft) => fail(g, error, soft),
    now,
    scope,
  });
  const stopTimers = () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = null;
    nextReadAt = 0;
    polling = null;
    reads.stop();
  };
  const later = (fn: () => void, seconds: number) => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(fn, seconds * 1000);
  };

  const markStale = () => {
    if (view.kind !== "report" || view.stale) {
      return;
    }
    stopTimers();
    set({ ...view, stale: true, nextCursor: null, upToDate: false, loadingRows: false });
  };

  const fail = (g: number, error: unknown, soft: boolean, retry?: { attempt: number; retryFailed: boolean; checks?: string[] | null }) => {
    if (!live(g)) {
      return;
    }
    const err = classifyHealthError(error);
    if (err.kind === "STALE" && view.kind === "report") {
      return markStale();
    }
    if (soft && view.kind === "report" && (err.kind === "FAILED" || err.kind === "INVALID_CURSOR")) {
      return set({ ...view, loadingRows: false, nextCursor: err.kind === "INVALID_CURSOR" ? null : view.nextCursor });
    }
    if (retry && RETRYABLE.includes(err.kind) && retry.attempt < HEALTH_LIMITS.startRetries) {
      const seconds = clampSeconds(err.retryAfterSeconds);
      set(errorToView(err.kind, now() + seconds * 1000));
      return later(() => void runStart(g, retry.attempt + 1, retry.retryFailed, retry.checks), seconds);
    }
    stopTimers();
    set(errorToView(err.kind, null));
  };

  const poll = (g: number, page: HealthReportPage, count: number, delaySeconds?: number) => {
    polling = null;
    if (!isRunning(page)) {
      return;
    }
    if (count >= HEALTH_LIMITS.polls) {
      return set({ kind: "error", checks: page.checks });
    }
    polling = { g, page, count };
    later(async () => {
      if (!live(g)) {
        return;
      }
      polling = null;
      nextReadAt = now() + 500;
      try {
        const next = await readHealthReport(projectId as string, page.reportId, { scope });
        if (!live(g) || view.kind !== "report" || view.report.reportId !== page.reportId || view.stale) {
          return;
        }
        if (next.revision !== page.revision) {
          return markStale();
        }
        set(pageToView(next, null));
        poll(g, next, count + 1);
      } catch (error) {
        fail(g, error, false);
      }
    }, delaySeconds ?? clampSeconds(page.retryAfterSeconds));
  };

  const runStart = async (g: number, attempt: number, retryFailed: boolean, checks?: string[] | null) => {
    if (!live(g)) {
      return;
    }
    const previous = view.kind === "report" && !view.stale && !isRunning(view.report) ? view.report : null;
    if (attempt === 0) {
      set({ kind: "starting" });
    }
    try {
      const page = await startHealthReport(projectId as string, retryFailed, scope, checks);
      if (!live(g)) {
        return;
      }
      const upToDate = !!previous && previous.reportId === page.reportId && previous.revision === page.revision && !isRunning(page);
      set(pageToView(page, null, upToDate));
      poll(g, page, 0);
    } catch (error) {
      fail(g, error, false, { attempt, retryFailed, checks });
    }
  };

  const refresh = (reportId: string, urgent = false) => {
    if (polling && polling.page.reportId === reportId && live(polling.g)) {
      poll(polling.g, polling.page, polling.count, urgent ? 0 : Math.max(0, nextReadAt - now()) / 1000);
    }
  };

  return {
    setProject(next) {
      if (next === projectId) {
        return;
      }
      gen += 1;
      looking = false;
      stopTimers();
      reads.reset();
      projectId = next;
      set({ kind: "idle" });
    },
    lookup() {
      const g = ++gen;
      stopTimers();
      if (!projectId) {
        return;
      }
      set({ kind: "idle" });
      looking = true;
      latestHealthReport(projectId, scope)
        .then((page) => {
          if (!live(g)) {
            return;
          }
          looking = false;
          set(pageToView(page, null));
          poll(g, page, 0);
        })
        .catch((error) => {
          if (!live(g)) {
            return;
          }
          looking = false;
          if (classifyHealthError(error).kind === "NOT_FOUND") {
            return set({ kind: "notChecked" });
          }
          fail(g, error, false);
        });
    },
    start(manual, checks) {
      const g = ++gen;
      stopTimers();
      reads.reset();
      void runStart(g, 0, manual || !!checks, checks);
    },
    stop() {
      if (view.kind === "report" && isRunning(view.report) && projectId) {
        const reportId = view.report.reportId;
        stopHealthReport(projectId, reportId, scope).then(() => refresh(reportId, true)).catch(() => undefined);
      }
    },
    refresh,
    showMore() {
      if (view.kind === "report" && view.nextCursor) {
        reads.readPage(view.nextCursor, view.code, true);
      }
    },
    setCode(code) {
      if (view.kind === "report" && view.code !== code) {
        reads.readPage(null, code, false);
      }
    },
    markStale,
    verify: () => reads.verify(),
    isFresh: () => view.kind === "idle" && !looking,
    dispose() {
      gen += 1;
      stopTimers();
      looking = false;
      projectId = null;
    },
  };
}
