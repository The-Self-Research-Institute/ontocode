export type HealthSeverity = "ERROR" | "WARNING" | "INFO";

export const HEALTH_SEVERITIES: HealthSeverity[] = ["ERROR", "WARNING", "INFO"];

export type HealthScope = "SAVED" | "DRAFT" | "PR" | "EDITS" | "SAVED_EDIT_RULES";

export type HealthTarget = "SAVED" | "DRAFT" | "EDITS" | "SAVED_EDIT_RULES" | { scope: "PR"; prId: string };

export const targetScope = (target: HealthTarget): HealthScope => (typeof target === "string" ? target : target.scope);

export type HealthReportStatus = "PENDING" | "RUNNING" | "COMPLETE" | "INCOMPLETE" | "FAILED";

export type HealthCheckCode =
  | "ISOLATED_CLASS"
  | "UNUSED_PROPERTY"
  | "MISSING_LABEL"
  | "SUBCLASS_CYCLE"
  | "IMPORT_RESOLUTION"
  | "DEPRECATED_IN_USE"
  | "LABEL_LANGUAGE"
  | "STRUCTURAL_INTEGRITY"
  | "SHACL_SHAPES";

export type HealthCheckStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETE"
  | "INCOMPLETE"
  | "SKIPPED"
  | "UNAVAILABLE"
  | "FAILED"
  | "NOT_READY"
  | "NOT_RUN";

export type HealthEntityType =
  | "CLASS"
  | "OBJECT_PROPERTY"
  | "DATA_PROPERTY"
  | "ANNOTATION_PROPERTY"
  | "INDIVIDUAL"
  | "DATATYPE";

export interface HealthCheckResult {
  code: HealthCheckCode | string;
  status: HealthCheckStatus | string;
  reason: string | null;
  durationMs?: number | null;
  unmatchedRules?: string[] | null;
}

export type HealthNavigationTarget =
  | { type: "ENTITY"; entityIri: string; entityType: HealthEntityType | string; entityLabel: string | null }
  | { type: "ONTOLOGY_IMPORTS"; importIri: string }
  | { type: "NONE"; entityIri: string | null; entityType: null; entityLabel: string | null };

export interface HealthIssue {
  id: string;
  code: string;
  severity: HealthSeverity;
  message: string;
  navigationTarget: HealthNavigationTarget;
  propertyIri?: string | null;
  fixAvailable: boolean;
  fixUnavailableReason?: string | null;
  shacl?: HealthShaclResult | null;
}

export interface HealthShaclResult {
  shapeIri: string | null;
  shapeLabel: string | null;
  path: string | null;
  value: string | null;
  constraint: string;
}

export interface HealthTotal {
  count: number;
  exact: boolean;
}

export interface HealthGroup {
  code: string;
  severity: HealthSeverity;
  count: number;
  items?: number | null;
}

export interface HealthReportPage {
  reportId: string;
  scope: HealthScope;
  revision: string;
  status: HealthReportStatus;
  issues: HealthIssue[];
  nextCursor: string | null;
  totalIssues: number | null;
  totalsBySeverity: Partial<Record<HealthSeverity, HealthTotal>>;
  checks: HealthCheckResult[];
  checkedAt: string | null;
  incompleteReasons: string[];
  retryAfterSeconds?: number | null;
  comparisonBaselineReportId?: string | null;
  groups: HealthGroup[];
}

export type HealthErrorKind =
  | "IMPORT_NOT_READY"
  | "SAVED_GRAPH_NOT_READY"
  | "DRAFT_NOT_READY"
  | "EDITS_NOT_READY"
  | "SNAPSHOT_UNAVAILABLE"
  | "BUSY"
  | "STALE"
  | "NOT_FOUND"
  | "INVALID_CURSOR"
  | "NO_ACCESS"
  | "FAILED";

export interface HealthError {
  kind: HealthErrorKind;
  retryAfterSeconds: number | null;
}
