import apiClient from "./apiClient";
import type { HealthError, HealthReportPage, HealthScope, HealthSeverity, HealthTarget } from "./healthReportTypes";

export const HEALTH_PAGE_LIMIT = "50";

const base = (projectId: string) => `/api/ontology/${encodeURIComponent(projectId)}/health-report`;

const unwrap = (raw: any): HealthReportPage => {
  const page = raw && typeof raw === "object" && "reportId" in raw ? raw : raw?.data;
  if (!page || typeof page.reportId !== "string") {
    throw Object.assign(new Error("Unexpected health report response"), { status: 500 });
  }
  return {
    ...page,
    issues: Array.isArray(page.issues) ? page.issues : [],
    checks: Array.isArray(page.checks) ? page.checks : [],
    totalsBySeverity: page.totalsBySeverity && typeof page.totalsBySeverity === "object" ? page.totalsBySeverity : {},
    incompleteReasons: Array.isArray(page.incompleteReasons) ? page.incompleteReasons : [],
    nextCursor: page.nextCursor ?? null,
    totalIssues: typeof page.totalIssues === "number" ? page.totalIssues : null,
    checkedAt: page.checkedAt ?? null,
    groups: Array.isArray(page.groups) ? page.groups : [],
  };
};

export const targetParams = (target: HealthTarget): Record<string, string> | undefined => {
  if (target === "SAVED") {
    return undefined;
  }
  if (typeof target === "string") {
    return { scope: target };
  }
  return { scope: "PR", prId: target.prId };
};

const scoped = (url: string, target: HealthTarget) => {
  const params = targetParams(target);
  return params ? `${url}?${new URLSearchParams(params).toString()}` : url;
};

export async function startHealthReport(
  projectId: string,
  retryFailed = false,
  target: HealthTarget = "SAVED",
  checks?: string[] | null,
): Promise<HealthReportPage> {
  const body = checks ? { retryFailed, checks } : retryFailed ? { retryFailed: true } : undefined;
  return unwrap(await apiClient.post(scoped(base(projectId), target), body));
}

export async function stopHealthReport(projectId: string, reportId: string, target: HealthTarget = "SAVED"): Promise<HealthReportPage> {
  return unwrap(await apiClient.post(scoped(`${base(projectId)}/${encodeURIComponent(reportId)}/stop`, target)));
}

export async function latestHealthReport(projectId: string, target: HealthTarget = "SAVED"): Promise<HealthReportPage> {
  return unwrap(await apiClient.get(scoped(`${base(projectId)}/latest`, target)));
}

export async function readHealthReport(
  projectId: string,
  reportId: string,
  options: { cursor?: string | null; severity?: HealthSeverity | null; code?: string | null; scope?: HealthTarget } = {},
): Promise<HealthReportPage> {
  const params: Record<string, string> = { limit: HEALTH_PAGE_LIMIT, ...targetParams(options.scope ?? "SAVED") };
  if (options.cursor) {
    params.cursor = options.cursor;
  }
  if (options.severity) {
    params.severity = options.severity;
  }
  if (options.code) {
    params.code = options.code;
  }
  return unwrap(await apiClient.get(`${base(projectId)}/${encodeURIComponent(reportId)}`, params));
}

export interface HealthWorkingCopy {
  unsavedEdits: boolean;
  editsRevision: string | null;
}

export async function healthWorkingCopy(projectId: string): Promise<HealthWorkingCopy> {
  const raw: any = await apiClient.get(`${base(projectId)}/working-copy`);
  const body = raw && typeof raw.unsavedEdits === "boolean" ? raw : raw?.data;
  return { unsavedEdits: body?.unsavedEdits === true, editsRevision: typeof body?.editsRevision === "string" ? body.editsRevision : null };
}

export interface HealthIssueIds {
  ids: Array<{ id: string; severity: HealthSeverity; code?: string; occurrences?: number | null }>;
  complete: boolean;
}

export async function healthReportIds(projectId: string, reportId: string, target: HealthTarget = "SAVED"): Promise<HealthIssueIds> {
  const raw: any = await apiClient.get(`${base(projectId)}/${encodeURIComponent(reportId)}/ids`, targetParams(target));
  const body = raw && Array.isArray(raw.ids) ? raw : raw?.data;
  return { ids: Array.isArray(body?.ids) ? body.ids : [], complete: body?.complete === true };
}

export interface HealthFixResult {
  applied: boolean;
  scope: HealthScope;
  revision: string;
  undoable: boolean;
  changeSetId?: string;
}

export async function fixHealthIssue(
  projectId: string,
  reportId: string,
  issueId: string,
  value: string,
  language?: string,
  scope: HealthScope = "SAVED",
): Promise<HealthFixResult> {
  const path = `${base(projectId)}/${encodeURIComponent(reportId)}/issues/${encodeURIComponent(issueId)}/fix`;
  const url = scope === "DRAFT" ? `${path}?draft=true` : path;
  const raw: any = await apiClient.post(url, language ? { value, language } : { value });
  return raw && typeof raw === "object" && "applied" in raw ? raw : raw?.data ?? raw;
}

export interface HealthSummary {
  projectId: string;
  reportId: string;
  status: HealthReportPage["status"];
  revision: string;
  errors?: number;
  warnings: number;
  info: number;
  exact: boolean;
  checkedAt: string | null;
}

export const SUMMARY_BATCH = 50;

export async function healthSummaries(projectIds: string[]): Promise<HealthSummary[]> {
  const raw: any = await apiClient.get("/api/ontology/health-report/summaries", { projectIds: projectIds.join(",") });
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.summaries) ? raw.summaries : Array.isArray(raw?.data) ? raw.data : [];
  return list.filter((item: any) => item && typeof item.projectId === "string");
}

const CODE_KINDS: Record<string, HealthError["kind"]> = {
  IMPORT_NOT_READY: "IMPORT_NOT_READY",
  SAVED_GRAPH_NOT_READY: "SAVED_GRAPH_NOT_READY",
  DRAFT_NOT_READY: "DRAFT_NOT_READY",
  EDITS_NOT_READY: "EDITS_NOT_READY",
  NO_UNSAVED_EDITS: "SNAPSHOT_UNAVAILABLE",
  EDIT_RULES_UNKNOWN: "SNAPSHOT_UNAVAILABLE",
  EDITS_NOT_AVAILABLE: "SNAPSHOT_UNAVAILABLE",
  PR_SNAPSHOT_UNAVAILABLE: "SNAPSHOT_UNAVAILABLE",
  HEALTH_REPORT_BUSY: "BUSY",
  STALE_REPORT: "STALE",
  REPORT_NOT_FOUND: "NOT_FOUND",
  INVALID_CURSOR: "INVALID_CURSOR",
};

export function classifyHealthError(error: unknown): HealthError {
  const err = error as { status?: number; data?: any };
  const body = err?.data && typeof err.data === "object" ? err.data : {};
  const retry = typeof body.retryAfterSeconds === "number" && body.retryAfterSeconds > 0 ? body.retryAfterSeconds : null;
  if (err?.status === 401 || err?.status === 403) {
    return { kind: "NO_ACCESS", retryAfterSeconds: null };
  }
  const known = typeof body.code === "string" ? CODE_KINDS[body.code] : undefined;
  if (known) {
    return { kind: known, retryAfterSeconds: retry };
  }
  if (err?.status === 429) {
    return { kind: "BUSY", retryAfterSeconds: retry };
  }
  return { kind: "FAILED", retryAfterSeconds: null };
}

export interface ShaclReportFile {
  filename: string;
  turtle: string;
}

export async function fetchShaclReport(
  projectId: string,
  reportId: string,
  target: HealthTarget = "SAVED",
): Promise<ShaclReportFile> {
  const raw: any = await apiClient.get(scoped(`${base(projectId)}/${encodeURIComponent(reportId)}/shacl`, target));
  const file = raw && typeof raw === "object" && "turtle" in raw ? raw : raw?.data;
  if (!file || typeof file.turtle !== "string" || typeof file.filename !== "string") {
    throw Object.assign(new Error("Unexpected SHACL report response"), { status: 500 });
  }
  return { filename: file.filename, turtle: file.turtle };
}

export interface HealthCsvFile {
  filename: string;
  csv: string;
}

export async function fetchHealthCsv(
  projectId: string,
  reportId: string,
  target: HealthTarget = "SAVED",
): Promise<HealthCsvFile> {
  const url = scoped(`${base(projectId)}/${encodeURIComponent(reportId)}/shacl`, target);
  const raw: any = await apiClient.get(`${url}${url.includes("?") ? "&" : "?"}format=csv`);
  const file = raw && typeof raw === "object" && "csv" in raw ? raw : raw?.data;
  if (!file || typeof file.csv !== "string" || typeof file.filename !== "string") {
    throw Object.assign(new Error("Unexpected report response"), { status: 500 });
  }
  return { filename: file.filename, csv: file.csv };
}
