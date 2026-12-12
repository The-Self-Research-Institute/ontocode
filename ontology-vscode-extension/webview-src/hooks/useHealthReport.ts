import { useEffect, useRef, useState } from "react";
import { subscribeHealthProgress } from "../services/healthReportTopic";
import { subscribeCommittedChange } from "../utils/committedChange";
import { isDesktop } from "../utils/desktop";
import { subscribeHealthImportCompleted, takeHealthImportCompleted } from "../utils/healthImportMarker";
import { createHealthMachine, type HealthMachine } from "../utils/healthReportMachine";
import type { HealthView } from "../utils/healthReportState";

const AMBIGUOUS_CHANGE_EVENTS = ["remoteEditReceived", "ontologyRollback", "collaborationReconnected", "ontologyChangesSaved"];

export interface HealthReportState {
  view: HealthView;
  machine: HealthMachine;
}

export function useHealthReport(projectId: string | null, ready: boolean): HealthReportState {
  const [view, setView] = useState<HealthView>({ kind: "idle" });
  const [machine] = useState(() => createHealthMachine(setView));
  const readyRef = useRef(ready);
  const decisionRef = useRef<{ projectId: string; auto: boolean } | null>(null);

  useEffect(() => {
    machine.setProject(projectId);
    return () => machine.dispose();
  }, [machine, projectId]);

  useEffect(() => {
    readyRef.current = ready;
    if (!projectId || !ready) {
      return;
    }
    const auto = takeHealthImportCompleted(projectId);
    const known = decisionRef.current?.projectId === projectId ? decisionRef.current : null;
    if (!auto && known && !machine.isFresh()) {
      return;
    }
    decisionRef.current = { projectId, auto: auto || !!known?.auto };
    if (decisionRef.current.auto) {
      machine.start(false);
    }
    else {
      machine.lookup();
    }
  }, [machine, projectId, ready]);

  useEffect(() => {
    if (!projectId) {
      return undefined;
    }
    const offImport = subscribeHealthImportCompleted((completedId) => {
      if (completedId !== projectId || !readyRef.current) {
        return;
      }
      takeHealthImportCompleted(completedId);
      decisionRef.current = { projectId: completedId, auto: true };
      machine.start(false);
    });
    const offCommitted = subscribeCommittedChange((change) => {
      if (change.projectId === projectId && !change.draft && !isDesktop()) {
        machine.markStale();
      }
    });
    const onAmbiguous = (event: Event) => {
      const changed = (event as CustomEvent).detail?.projectId;
      if (!changed || changed === projectId) {
        machine.verify();
      }
    };
    AMBIGUOUS_CHANGE_EVENTS.forEach((name) => window.addEventListener(name, onAmbiguous));
    const offProgress = subscribeHealthProgress(projectId, (event) => machine.refresh(event.reportId));
    return () => {
      offProgress();
      offImport();
      offCommitted();
      AMBIGUOUS_CHANGE_EVENTS.forEach((name) => window.removeEventListener(name, onAmbiguous));
    };
  }, [machine, projectId]);

  return { view, machine };
}
