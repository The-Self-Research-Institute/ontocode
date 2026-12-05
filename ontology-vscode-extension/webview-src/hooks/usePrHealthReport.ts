import { useEffect, useMemo, useRef, useState } from "react";
import { classifyHealthError, healthReportIds, type HealthIssueIds } from "../services/healthReportService";
import type { HealthReportStatus, HealthTarget } from "../services/healthReportTypes";
import { compareReports, type HealthComparison } from "../utils/healthReportCompare";
import { createHealthMachine, type HealthMachine } from "../utils/healthReportMachine";
import { isRunning, type HealthView } from "../utils/healthReportState";

export interface PrHealthReportState {
  view: HealthView;
  machine: HealthMachine;
  comparison: HealthComparison | null;
  newErrors: number | null;
}

interface PrComparison {
  comparison: HealthComparison;
  newErrors: number | null;
}

function comparePr(baselineId: string, baseIds: HealthIssueIds, reportId: string, status: HealthReportStatus, prIds: HealthIssueIds): PrComparison {
  const baseline = { reportId: baselineId, status: baseIds.complete ? ("COMPLETE" as const) : ("INCOMPLETE" as const) };
  const comparison = compareReports(baseline, baseIds, { reportId, status }, prIds, "PR");
  const newErrors = comparison.fixedIds
    ? prIds.ids.filter((entry) => entry.severity === "ERROR" && comparison.newIds.has(entry.id)).length
    : null;
  return { comparison, newErrors };
}

export function usePrHealthReport(projectId: string | null, prId: string | null, enabled: boolean, version = ""): PrHealthReportState {
  const [view, setView] = useState<HealthView>({ kind: "idle" });
  const [compared, setCompared] = useState<PrComparison | null>(null);
  const target = useMemo<HealthTarget | null>(() => (prId ? { scope: "PR", prId } : null), [prId, version]);
  const machine = useMemo(() => createHealthMachine(setView, Date.now, target ?? "SAVED"), [target]);
  const lookedUp = useRef<string | null>(null);
  const idsCache = useRef(new Map<string, Promise<HealthIssueIds>>());
  const report = view.kind === "report" && !view.stale && !isRunning(view.report) ? view.report : null;
  const reportId = report?.reportId ?? null;
  const status = report?.status ?? null;
  const baselineId = report?.comparisonBaselineReportId ?? null;

  useEffect(() => {
    setView({ kind: "idle" });
    setCompared(null);
    lookedUp.current = null;
    idsCache.current.clear();
    machine.setProject(target ? projectId : null);
    return () => machine.dispose();
  }, [machine, projectId, target]);

  useEffect(() => {
    if (!enabled || !projectId || !target) {
      return;
    }
    const key = `${projectId}|${prId}|${version}`;
    if (lookedUp.current === key) {
      return;
    }
    lookedUp.current = key;
    machine.lookup();
  }, [machine, projectId, prId, version, target, enabled]);

  useEffect(() => {
    if (!projectId || !target || !reportId || !status || !baselineId) {
      setCompared(null);
      return undefined;
    }
    let cancelled = false;
    const load = (id: string) => {
      if (!idsCache.current.has(id)) {
        idsCache.current.set(id, healthReportIds(projectId, id, target));
      }
      return idsCache.current.get(id) as Promise<HealthIssueIds>;
    };
    Promise.all([load(baselineId), load(reportId)])
      .then(([baseIds, prIds]) => {
        if (!cancelled) {
          setCompared(comparePr(baselineId, baseIds, reportId, status, prIds));
        }
      })
      .catch((error) => {
        idsCache.current.delete(baselineId);
        idsCache.current.delete(reportId);
        if (cancelled) {
          return;
        }
        setCompared(null);
        if (classifyHealthError(error).kind === "STALE") {
          machine.markStale();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [machine, projectId, target, reportId, status, baselineId]);

  return { view, machine, comparison: compared?.comparison ?? null, newErrors: compared?.newErrors ?? null };
}
