import { useCallback, useEffect, useState } from "react";
import type { HealthCheckResult } from "../services/healthReportTypes";
import { availableChecks, loadCheckChoice, pickedOf, saveCheckChoice } from "../utils/healthCheckChoice";

export interface HealthCheckChoice {
  codes: string[];
  picked: string[];
  durations: Record<string, number>;
  request: string[] | null;
  pick: (codes: string[]) => void;
}

export function useHealthCheckChoice(userId: string, checks: HealthCheckResult[]): HealthCheckChoice {
  const [choice, setChoice] = useState<string[] | null>(() => loadCheckChoice(userId));
  const [durations, setDurations] = useState<Record<string, number>>({});

  useEffect(() => {
    setChoice(loadCheckChoice(userId));
  }, [userId]);

  useEffect(() => {
    setDurations((current) => {
      const fresh = checks.filter((check) => typeof check.durationMs === "number" && current[check.code] !== check.durationMs);
      if (fresh.length === 0) {
        return current;
      }
      const next = { ...current };
      fresh.forEach((check) => {
        next[check.code] = check.durationMs as number;
      });
      return next;
    });
  }, [checks]);

  const pick = useCallback((codes: string[]) => {
    setChoice(codes);
    saveCheckChoice(userId, codes);
  }, [userId]);

  const codes = availableChecks(checks);
  const picked = pickedOf(choice, codes);
  return { codes, picked, durations, request: picked.length === codes.length ? null : picked, pick };
}
