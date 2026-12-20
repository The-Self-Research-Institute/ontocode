import { localStorage } from "./appStorage";
import type { HealthCheckResult } from "../services/healthReportTypes";

export const HEALTH_CHECK_ORDER = [
  "SUBCLASS_CYCLE",
  "MISSING_LABEL",
  "IMPORT_RESOLUTION",
  "DEPRECATED_IN_USE",
  "UNUSED_PROPERTY",
  "LABEL_LANGUAGE",
  "ISOLATED_CLASS",
  "STRUCTURAL_INTEGRITY",
];

export const QUICK_CHECK_MS = 10_000;

const key = (userId: string) => `ontocode.health.checks.${userId || "anonymous"}`;

export function availableChecks(checks: HealthCheckResult[]): string[] {
  return checks.length > 0 ? checks.map((check) => check.code) : HEALTH_CHECK_ORDER;
}

export function loadCheckChoice(userId: string): string[] | null {
  try {
    const raw = localStorage.getItem(key(userId));
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((code): code is string => typeof code === "string") : null;
  } catch {
    return null;
  }
}

export function saveCheckChoice(userId: string, codes: string[]): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(codes));
  } catch {
    return;
  }
}

export function pickedOf(choice: string[] | null, codes: string[]): string[] {
  return choice === null ? codes : codes.filter((code) => choice.includes(code));
}

export function estimateText(ms: number | null | undefined): string | null {
  if (typeof ms !== "number") {
    return null;
  }
  if (ms < 1000) {
    return "under 1 s";
  }
  if (ms < 60_000) {
    return `about ${Math.round(ms / 1000)} s`;
  }
  return `about ${Math.round(ms / 60_000)} min`;
}
