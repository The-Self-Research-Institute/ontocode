import { useEffect, useState } from "react";
import { fetchSavedShapes, readShapes } from "../services/healthShapesService";
import { subscribeCommittedChange, subscribeProjectSaved } from "../utils/committedChange";
import { compareRules, type RulesChange, type RulesText } from "../utils/healthRules";

export type HealthRulesMode = "FILE" | "DRAFT" | null;

export interface HealthRules {
  change: RulesChange;
  saved: RulesText;
  edits: RulesText;
}

const NONE: HealthRules = { change: "SAME", saved: { known: true, text: null }, edits: { known: true, text: null } };

const fromList = (values: string[]): RulesText => (values.length <= 1 ? { known: true, text: values[0] ?? null } : { known: false, text: null });

async function load(projectId: string, mode: "FILE" | "DRAFT"): Promise<HealthRules> {
  const [saved, edits] = await Promise.all([
    mode === "FILE" ? fetchSavedShapes(projectId).then((value) => value ?? { known: false, text: null }) : readShapes(projectId, false).then(fromList),
    readShapes(projectId, mode === "DRAFT").then(fromList),
  ]);
  return { change: compareRules(saved, edits), saved, edits };
}

export function useHealthRules(projectId: string | null, open: boolean, mode: HealthRulesMode): HealthRules {
  const [state, setState] = useState<HealthRules>(NONE);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!projectId || !open || !mode) {
      return undefined;
    }
    const bump = () => setTick((value) => value + 1);
    const offChange = subscribeCommittedChange((change) => {
      if (change.projectId === projectId) {
        bump();
      }
    });
    const offSaved = subscribeProjectSaved(projectId, bump);
    return () => {
      offChange();
      offSaved();
    };
  }, [projectId, open, mode]);

  useEffect(() => {
    if (!projectId || !open || !mode) {
      setState(NONE);
      return undefined;
    }
    let cancelled = false;
    load(projectId, mode)
      .then((next) => {
        if (!cancelled) {
          setState(next);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ change: "UNKNOWN", saved: { known: false, text: null }, edits: { known: false, text: null } });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, open, mode, tick]);

  return state;
}
