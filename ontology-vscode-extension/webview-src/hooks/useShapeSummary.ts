import { useEffect, useRef, useState } from "react";
import { fetchShapeSummary, type ShapeSummary } from "../services/healthShapesService";

export type ShapeSummaryState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; summary: ShapeSummary }
  | { kind: "error" };

export const SUMMARY_DEBOUNCE_MS = 600;

export function useShapeSummary(projectId: string, text: string | null, enabled = true): ShapeSummaryState {
  const [state, setState] = useState<ShapeSummaryState>({ kind: "idle" });
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    if (!enabled || text === null || !text.trim()) {
      setState({ kind: "idle" });
      return undefined;
    }
    setState({ kind: "loading" });
    const timer = setTimeout(() => {
      fetchShapeSummary(projectId, text).then(
        (summary) => {
          if (request === latest.current) {
            setState({ kind: "ready", summary });
          }
        },
        () => {
          if (request === latest.current) {
            setState({ kind: "error" });
          }
        },
      );
    }, SUMMARY_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [projectId, text, enabled]);

  return state;
}
