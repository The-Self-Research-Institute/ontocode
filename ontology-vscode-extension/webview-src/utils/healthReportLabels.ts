import type { HealthCheckResult, HealthIssue, HealthSeverity } from "../services/healthReportTypes";

const CHECK_NAMES: Record<string, string> = {
  IMPORT_RESOLUTION: "Broken imports",
  SUBCLASS_CYCLE: "Subclass loops",
  MISSING_LABEL: "Missing labels",
  ISOLATED_CLASS: "Isolated classes",
  UNUSED_PROPERTY: "Unused properties",
  SHACL_SHAPES: "Shape rules",
};

const ISSUE_NAMES: Record<string, string> = {
  BROKEN_IMPORT: "Broken import",
  SUBCLASS_CYCLE: "Subclass loop",
  MISSING_LABEL: "Missing label",
  ISOLATED_CLASS: "Isolated class",
  UNUSED_PROPERTY: "Unused property",
  SHACL_RESULT: "Shape rule",
};

const ENTITY_TYPES: Record<string, string> = {
  CLASS: "Class",
  OBJECT_PROPERTY: "Object property",
  DATA_PROPERTY: "Data property",
  ANNOTATION_PROPERTY: "Annotation property",
  INDIVIDUAL: "Individual",
  DATATYPE: "Datatype",
};

const humanize = (code: string): string => {
  const words = code.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const checkName = (code: string): string => CHECK_NAMES[code] ?? humanize(code);

export const issueName = (code: string): string => ISSUE_NAMES[code] ?? humanize(code);

export const entityTypeName = (type: string): string => ENTITY_TYPES[type] ?? humanize(type);

export function isSettledCheck(check: HealthCheckResult): boolean {
  return check.status === "COMPLETE" || (check.status === "SKIPPED" && check.reason === "NO_SHAPES");
}

export function checkStatusText(check: HealthCheckResult): string {
  if (check.reason === "DEADLINE" || check.status === "TIMED_OUT") {
    return "Stopped at the time limit";
  }
  if (check.reason === "ROW_LIMIT") {
    return "Stopped at the result limit";
  }
  if (check.reason === "NO_SHAPES") {
    return "No shape rules yet";
  }
  if (check.reason === "SHAPES_INVALID") {
    return "Shape rules could not be read";
  }
  if (check.reason === "IMPORT_RESOLUTION_UNVERIFIED") {
    return "Could not be verified";
  }
  switch (check.status) {
    case "PENDING":
      return "Waiting";
    case "RUNNING":
      return "Running";
    case "COMPLETE":
      return "Finished";
    case "INCOMPLETE":
      return "Stopped early";
    case "SKIPPED":
      return "Not run";
    case "NOT_READY":
      return "Not ready";
    case "FAILED":
      return "Failed";
    default:
      return "Not available";
  }
}

export function unfinishedSummary(checks: HealthCheckResult[]): string {
  return checks
    .filter((check) => !isSettledCheck(check))
    .map((check) => `${checkName(check.code)} (${checkStatusText(check).toLowerCase()})`)
    .join(", ");
}

const shortIri = (raw: string): string => {
  const iri = raw.replace(/^<(.*)>$/, "$1");
  const cut = Math.max(iri.lastIndexOf("#"), iri.lastIndexOf("/"));
  return cut >= 0 && cut < iri.length - 1 ? iri.slice(cut + 1) : iri;
};

export function issueTitle(issue: HealthIssue): { name: string; kind: string } {
  const target = issue.navigationTarget;
  if (target.type === "ONTOLOGY_IMPORTS") {
    return { name: shortIri(target.importIri), kind: "Import" };
  }
  return { name: target.entityLabel || shortIri(target.entityIri), kind: entityTypeName(target.entityType) };
}

export function openLabel(issue: HealthIssue): string {
  const target = issue.navigationTarget;
  if (target.type === "ONTOLOGY_IMPORTS") {
    return "Open Active Ontology › Imports";
  }
  return `Open ${entityTypeName(target.entityType).toLowerCase()}`;
}

export function severityWord(severity: HealthSeverity, count = 1): string {
  if (severity === "ERROR") {
    return count === 1 ? "Error" : "Errors";
  }
  if (severity === "WARNING") {
    return count === 1 ? "Warning" : "Warnings";
  }
  return "Info";
}

export function shaclDetail(issue: HealthIssue): string | null {
  const result = issue.shacl;
  if (!result) {
    return null;
  }
  const parts = [`Shape: ${result.shapeLabel || shortIri(result.shapeIri)}`];
  if (result.path) {
    parts.push(`property: ${shortIri(result.path)}`);
  }
  if (result.value) {
    parts.push(`value: ${result.value}`);
  }
  return parts.join(" · ");
}
