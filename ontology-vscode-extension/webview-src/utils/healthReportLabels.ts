import type { HealthCheckResult, HealthIssue, HealthSeverity } from "../services/healthReportTypes";

const CHECK_NAMES: Record<string, string> = {
  IMPORT_RESOLUTION: "Broken imports",
  SUBCLASS_CYCLE: "Subclass loops",
  MISSING_LABEL: "Missing labels",
  ISOLATED_CLASS: "Isolated classes",
  UNUSED_PROPERTY: "Unused properties",
  DEPRECATED_IN_USE: "Deprecated but used",
  LABEL_LANGUAGE: "Label languages",
  STRUCTURAL_INTEGRITY: "RDF and OWL structure",
  SHACL_SHAPES: "Shape rules",
};

const ISSUE_NAMES: Record<string, string> = {
  BROKEN_IMPORT: "Broken import",
  IMPORT_NOT_CHECKED: "Import not checked",
  SUBCLASS_CYCLE: "Subclass loop",
  MISSING_LABEL: "Missing label",
  ISOLATED_CLASS: "Isolated class",
  UNUSED_PROPERTY: "Unused property",
  DEPRECATED_IN_USE: "Deprecated but used",
  LABEL_LANGUAGE: "Label languages",
  STRUCTURAL_INTEGRITY: "Structural warning",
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

const REASON_TEXT: Record<string, string> = {
  TIME_LIMIT: "Time limit reached",
  STOPPED: "Stopped",
  STRUCTURE_LIMIT: "Scan limit reached, findings and counts may be incomplete",
  TOO_MANY: "Too many issues to list",
  TOO_BIG: "Too big to check",
  CHECK_FAILED: "Failed",
  SAVED_GRAPH_SCOPE_UNVERIFIED: "Couldn't read this file's graphs",
  SAVED_INPUT_LIMIT: "Too big to read on this computer",
  UNSUPPORTED_SAVED_FORMAT: "Saved file format isn't supported by Health",
  SAVED_RDF_PARSE_ERROR: "Could not parse the saved file, check its format and syntax",
  SAVED_GRAPH_UNAVAILABLE: "Couldn't read the saved file",
  SHAPES_LIMIT: "Shape rules exceed the size limit",
  SHAPES_UNSUPPORTED: "Shape rules use a feature Health doesn't support",
  SHACL_DATA_LIMIT: "Too big for shape rules",
  SHACL_DATA_FORMAT: "Couldn't read this file for shape rules",
  SHACL_DATA_UNAVAILABLE: "Couldn't read the ontology for shape rules",
  REPORT_FAILED: "Failed",
};

const BROKEN_ESCAPE = /^SAVED_BROKEN_ESCAPE:(\d+)$/;

const brokenEscapeText = (reason: string | null | undefined): string | null => {
  const line = BROKEN_ESCAPE.exec(reason ?? "")?.[1];
  return line ? `Broken character escape (a wrong code after a backslash) on line ${line} of the saved file` : null;
};

export const isNotPicked = (check: HealthCheckResult): boolean => check.status === "NOT_RUN" && !check.reason;

const NEVER_WORTH_RETRYING = new Set([
  "SAVED_RDF_PARSE_ERROR", "STRUCTURE_LIMIT", "SAVED_INPUT_LIMIT", "UNSUPPORTED_SAVED_FORMAT", "TOO_BIG", "SHAPES_LIMIT", "SHAPES_UNSUPPORTED", "SHAPES_INVALID",
  "SHACL_DATA_LIMIT", "SHACL_DATA_FORMAT",
]);

export const canRetryCheck = (check: HealthCheckResult): boolean =>
  !isSettledCheck(check) && !isNotPicked(check) && check.status !== "PENDING" && check.status !== "RUNNING"
  && !NEVER_WORTH_RETRYING.has(check.reason ?? "") && !brokenEscapeText(check.reason);

export const allTooBigToRead = (checks: HealthCheckResult[]): boolean => {
  const picked = checks.filter((check) => !isNotPicked(check));
  return picked.length > 0 && picked.every((check) => check.reason === "SAVED_INPUT_LIMIT");
};

export function checkStatusText(check: HealthCheckResult): string {
  const brokenEscape = brokenEscapeText(check.reason);
  if (brokenEscape) {
    return brokenEscape;
  }
  if (check.reason && REASON_TEXT[check.reason]) {
    return REASON_TEXT[check.reason];
  }
  if (isNotPicked(check)) {
    return "Not picked";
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
    case "NOT_RUN":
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
    .filter((check) => !isSettledCheck(check) && !isNotPicked(check))
    .map((check) => `${checkName(check.code)} (${checkStatusText(check).toLowerCase()})`)
    .join(", ");
}

const shortIri = (raw: string | null | undefined): string => {
  if (!raw) {
    return "";
  }
  const iri = raw.replace(/^<(.*)>$/, "$1");
  const cut = Math.max(iri.lastIndexOf("#"), iri.lastIndexOf("/"));
  return cut >= 0 && cut < iri.length - 1 ? iri.slice(cut + 1) : iri;
};

export function issueTitle(issue: HealthIssue): { name: string; kind: string } {
  const target = issue.navigationTarget;
  if (target.type === "ONTOLOGY_IMPORTS") {
    return { name: shortIri(target.importIri), kind: "Import" };
  }
  if (target.type === "NONE") {
    return { name: target.entityLabel || shortIri(target.entityIri) || "Unnamed item", kind: issue.code === "STRUCTURAL_INTEGRITY" ? "" : "Item" };
  }
  return { name: target.entityLabel || shortIri(target.entityIri), kind: entityTypeName(target.entityType) };
}

export function openLabel(issue: HealthIssue): string {
  const target = issue.navigationTarget;
  if (target.type === "ONTOLOGY_IMPORTS") {
    return "Open Active Ontology › Imports";
  }
  if (target.type === "NONE") {
    return "";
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

const SHACL_CHECK_WORDS: Record<string, string> = {
  MinCountConstraintComponent: "Missing value",
  MaxCountConstraintComponent: "Too many values",
  DatatypeConstraintComponent: "Wrong type",
  InConstraintComponent: "Not one of the allowed values",
  ClassConstraintComponent: "Not the right kind of item",
  NotConstraintComponent: "Not allowed here",
  HasValueConstraintComponent: "Required value missing",
  NodeKindConstraintComponent: "Wrong kind of value",
  PatternConstraintComponent: "Text doesn't match the pattern",
  MinLengthConstraintComponent: "Too short",
  MaxLengthConstraintComponent: "Too long",
  MinInclusiveConstraintComponent: "Number too small",
  MaxInclusiveConstraintComponent: "Number too large",
  MinExclusiveConstraintComponent: "Number too small",
  MaxExclusiveConstraintComponent: "Number too large",
  UniqueLangConstraintComponent: "Two values in the same language",
  LanguageInConstraintComponent: "Language not allowed",
};

export function shaclCheckWord(issue: HealthIssue): string | null {
  const constraint = issue.shacl?.constraint;
  return constraint ? SHACL_CHECK_WORDS[constraint] ?? null : null;
}

export function shaclDetail(issue: HealthIssue): string | null {
  const result = issue.shacl;
  if (!result) {
    return null;
  }
  const parts = [`Shape: ${result.shapeLabel || shortIri(result.shapeIri) || "unnamed rule"}`];
  if (result.path) {
    parts.push(`property: ${shortIri(result.path)}`);
  }
  if (result.value) {
    parts.push(`value: ${result.value}`);
  }
  return parts.join(" · ");
}

export function shapeSummaryNote(reason: string | null): string {
  if (reason === "SHAPES_LIMIT") {
    return "These rules are over the size limit, so they can't be summarised.";
  }
  if (reason === "SHAPES_UNSUPPORTED") {
    return "These rules use a feature Health doesn't support, so they can't be summarised.";
  }
  if (reason === "SHAPES_INVALID") {
    return "These rules could not be read, so they can't be summarised.";
  }
  return "Couldn't summarise these rules.";
}
