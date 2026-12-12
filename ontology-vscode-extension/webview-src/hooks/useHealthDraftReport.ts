import { useEffect, useRef, useState } from "react";
import { healthReportIds, type HealthIssueIds } from "../services/healthReportService";
import { subscribeCommittedChange } from "../utils/committedChange";
import { compareReports, type HealthComparison } from "../utils/healthReportCompare";
import { createHealthMachine, type HealthMachine } from "../utils/healthReportMachine";
import { isRunning, type HealthView } from "../utils/healthReportState";

export interface HealthDraftReportState {
  view: HealthView;
  machine: HealthMachine;
  comparison: HealthComparison | null;
}

const terminalReport = (view: HealthView) =>
  view.kind === "report" && !view.stale && !isRunning(view.report) ? view.report : null;

export function useHealthDraftReport(
  projectId: string | null,
  enabled: boolean,
  savedView: HealthView,
  target: "DRAFT" | "EDITS" | "SAVED_EDIT_RULES" = "DRAFT",
  baseTarget: "SAVED" | "SAVED_EDIT_RULES" = "SAVED",
): HealthDraftReportState {
  const [view, setView] = useState<HealthView>({ kind: "idle" });
  const [machine] = useState(() => createHealthMachine(setView, Date.now, target));
  const [comparison, setComparison] = useState<HealthComparison | null>(null);
  const lookedUpRef = useRef<string | null>(null);
  const idsRef = useRef(new Map<string, Promise<HealthIssueIds>>());
  const saved = terminalReport(savedView);
  const draft = terminalReport(view);

  useEffect(() => {
    machine.setProject(projectId);
    lookedUpRef.current = null;
    idsRef.current.clear();
    return () => machine.dispose();
  }, [machine, projectId]);

  useEffect(() => {
    if (!projectId || !enabled || lookedUpRef.current === projectId) {
      return;
    }
    lookedUpRef.current = projectId;
    machine.lookup();
  }, [machine, projectId, enabled]);

  useEffect(() => {
    if (!projectId) {
      return undefined;
    }
    return subscribeCommittedChange((change) => {
      if (change.projectId === projectId) {
        machine.markStale();
      }
    });
  }, [machine, projectId]);

  useEffect(() => {
    if (!projectId || !saved || !draft) {
      setComparison(null);
      return undefined;
    }
    let cancelled = false;
    const load = (reportId: string, scope: "SAVED" | "DRAFT" | "EDITS" | "SAVED_EDIT_RULES") => {
      const key = `${scope}:${reportId}`;
      if (!idsRef.current.has(key)) {
        idsRef.current.set(key, healthReportIds(projectId, reportId, scope));
      }
      return idsRef.current.get(key) as Promise<HealthIssueIds>;
    };
    Promise.all([load(saved.reportId, baseTarget), load(draft.reportId, target)])
      .then(([savedIds, draftIds]) => {
        if (!cancelled) {
          setComparison({ ...compareReports(saved, savedIds, draft, draftIds, target as "DRAFT" | "EDITS"), sharedRules: baseTarget === "SAVED_EDIT_RULES" });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setComparison(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, saved, draft, target, baseTarget]);

  return { view, machine, comparison };
}
