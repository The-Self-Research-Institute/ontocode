import { useEffect, useRef } from "react";
import { subscribeProjectSaved } from "../utils/committedChange";
import { isRunning, type HealthView } from "../utils/healthReportState";

const REFRESH_DELAY_MS = 700;

interface RefreshAfterSave {
  enabled: boolean;
  projectId: string;
  view: HealthView;
  start: () => void;
}

export function useHealthRefreshAfterSave({ enabled, projectId, view, start }: RefreshAfterSave): void {
  const viewRef = useRef(view);
  viewRef.current = view;
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    if (!enabled || !projectId) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribeProjectSaved(projectId, () => {
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        const current = viewRef.current;
        if (current.kind === "report" && !isRunning(current.report)) {
          startRef.current();
        }
      }, REFRESH_DELAY_MS);
    });
    return () => {
      off();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [enabled, projectId]);
}
