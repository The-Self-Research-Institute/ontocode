import { useCallback, useEffect, useRef, useState } from "react";
import { readShapes, saveShapes, ShapesError, type ShapesErrorKind } from "../services/healthShapesService";
import { subscribeCommittedChange } from "../utils/committedChange";

export type ShapesLoad =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "ready"; values: string[] }
  | { kind: "error"; error: ShapesErrorKind };

export interface ShapesFailure {
  kind: ShapesErrorKind;
  detail?: string;
}

export interface HealthShapesState {
  load: ShapesLoad;
  reload: () => void;
  save: (previous: string | null, next: string) => Promise<ShapesFailure | null>;
}

const kindOf = (error: unknown): ShapesErrorKind => (error instanceof ShapesError ? error.kind : "FAILED");

const failureOf = (error: unknown): ShapesFailure =>
  error instanceof ShapesError ? { kind: error.kind, detail: error.detail } : { kind: "FAILED" };

export function useHealthShapes(projectId: string, draft: boolean, open: boolean): HealthShapesState {
  const [load, setLoad] = useState<ShapesLoad>({ kind: "closed" });
  const gen = useRef(0);

  const reload = useCallback(() => {
    const g = ++gen.current;
    setLoad({ kind: "loading" });
    readShapes(projectId, draft)
      .then((values) => {
        if (g === gen.current) {
          setLoad({ kind: "ready", values });
        }
      })
      .catch((error) => {
        if (g === gen.current) {
          setLoad({ kind: "error", error: kindOf(error) });
        }
      });
  }, [projectId, draft]);

  useEffect(() => {
    if (open) {
      reload();
      return undefined;
    }
    gen.current += 1;
    setLoad({ kind: "closed" });
    return undefined;
  }, [open, reload]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    return subscribeCommittedChange((change) => {
      if (change.projectId === projectId && change.draft === draft && change.direction !== "APPLY") {
        reload();
      }
    });
  }, [open, projectId, draft, reload]);

  const save = useCallback(
    async (previous: string | null, next: string): Promise<ShapesFailure | null> => {
      const g = ++gen.current;
      try {
        await saveShapes(projectId, draft, previous, next);
        if (g === gen.current) {
          setLoad({ kind: "ready", values: [next] });
        }
        return null;
      } catch (error) {
        return failureOf(error);
      }
    },
    [projectId, draft],
  );

  return { load, reload, save };
}
