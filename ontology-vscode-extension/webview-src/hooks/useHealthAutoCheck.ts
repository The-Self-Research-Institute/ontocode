import { useEffect, useRef } from "react";
import type { HealthView } from "../utils/healthReportState";

interface AutoCheck {
  open: boolean;
  key: string;
  ready: boolean;
  enabled: boolean;
  view: HealthView;
  start: () => void;
}

export function useHealthAutoCheck({ open, key, ready, enabled, view, start }: AutoCheck): void {
  const started = useRef(new Set<string>());
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    if (!open || !ready || !enabled || view.kind !== "notChecked" || started.current.has(key)) {
      return;
    }
    started.current.add(key);
    startRef.current();
  }, [open, key, ready, enabled, view.kind]);
}
