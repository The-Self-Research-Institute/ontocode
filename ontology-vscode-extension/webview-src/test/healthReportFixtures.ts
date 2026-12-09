import type { HealthIssue, HealthReportPage } from "../services/healthReportTypes";

export const CHECK_CODES = ["ISOLATED_CLASS", "UNUSED_PROPERTY", "MISSING_LABEL", "SUBCLASS_CYCLE", "IMPORT_RESOLUTION"];

export function issue(id: string, overrides: Partial<HealthIssue> = {}): HealthIssue {
  return {
    id,
    code: "MISSING_LABEL",
    severity: "WARNING",
    message: "No rdfs:label or skos:prefLabel.",
    navigationTarget: { type: "ENTITY", entityIri: `http://ex.org/${id}`, entityType: "CLASS", entityLabel: null },
    fixAvailable: false,
    ...overrides,
  };
}

export function page(overrides: Partial<HealthReportPage> = {}): HealthReportPage {
  return {
    reportId: "r1",
    scope: "SAVED",
    revision: "7",
    status: "COMPLETE",
    issues: [],
    nextCursor: null,
    totalIssues: 0,
    totalsBySeverity: { WARNING: { count: 0, exact: true }, INFO: { count: 0, exact: true } },
    checks: CHECK_CODES.map((code) => ({ code, status: "COMPLETE", reason: null })),
    checkedAt: "2026-12-05T10:00:00Z",
    incompleteReasons: [],
    groups: [],
    ...overrides,
  };
}

export function running(overrides: Partial<HealthReportPage> = {}): HealthReportPage {
  return page({
    status: "RUNNING",
    totalIssues: null,
    totalsBySeverity: {},
    checks: CHECK_CODES.map((code) => ({ code, status: "PENDING", reason: null })),
    checkedAt: null,
    retryAfterSeconds: 3,
    ...overrides,
  });
}

export function problems(warnings: number, info: number, overrides: Partial<HealthReportPage> = {}): HealthReportPage {
  const issues = [
    ...Array.from({ length: warnings }, (_, i) => issue(`w${i}`)),
    ...Array.from({ length: info }, (_, i) => issue(`i${i}`, { code: "ISOLATED_CLASS", severity: "INFO" })),
  ];
  return page({
    issues: issues.slice(0, 50),
    nextCursor: issues.length > 50 ? "c50" : null,
    totalIssues: issues.length,
    totalsBySeverity: { WARNING: { count: warnings, exact: true }, INFO: { count: info, exact: true } },
    ...overrides,
  });
}

export function apiError(status: number, body?: Record<string, unknown>) {
  return Object.assign(new Error(String(body?.message ?? status)), { status, data: body });
}

export const notFound = () =>
  apiError(404, { code: "REPORT_NOT_FOUND", status: "UNAVAILABLE", message: "No health report is available for this saved version." });
