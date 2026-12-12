import { useEffect, useState } from "react";
import { healthWorkingCopy, type HealthWorkingCopy } from "../services/healthReportService";
import { subscribeCommittedChange } from "../utils/committedChange";
import { isDesktop } from "../utils/desktop";

const NONE: HealthWorkingCopy = { unsavedEdits: false, editsRevision: null };

export function useHealthWorkingCopy(projectId: string | null, open: boolean): HealthWorkingCopy {
  const [state, setState] = useState<HealthWorkingCopy>(NONE);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!projectId || !open || !isDesktop()) {
      setState(NONE);
      return undefined;
    }
    return subscribeCommittedChange((change) => {
      if (change.projectId === projectId) {
        setTick((value) => value + 1);
      }
    });
  }, [projectId, open]);

  useEffect(() => {
    if (!projectId || !open || !isDesktop()) {
      return undefined;
    }
    let cancelled = false;
    healthWorkingCopy(projectId)
      .then((next) => {
        if (!cancelled) {
          setState(next);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState(NONE);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, open, tick]);

  return state;
}
