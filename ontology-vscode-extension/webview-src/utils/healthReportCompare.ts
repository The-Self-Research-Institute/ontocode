import type { HealthIssueIds } from "../services/healthReportService";
import type { HealthCheckResult, HealthIssue, HealthReportPage } from "../services/healthReportTypes";

export type HealthCompareGroup = "NEW" | "ALREADY" | "FIXED";

export type HealthCompareKind = "DRAFT" | "PR" | "EDITS";

export interface HealthComparison {
  savedReportId: string;
  draftReportId: string;
  newIds: Set<string>;
  alreadyIds: Set<string>;
  fixedIds: Set<string> | null;
  soFar: boolean;
  notCompared: string[];
  ruleChanges: number;
  kind: HealthCompareKind;
  sharedRules?: boolean;
}

const fromShapeRules = (code: string | undefined) => typeof code === "string" && code.startsWith("SHACL");

export const GROUP_LABELS: Record<HealthCompareGroup, string> = {
  NEW: "New in my draft",
  ALREADY: "Already there",
  FIXED: "Fixed in my draft",
};

export const PR_GROUP_LABELS: Record<HealthCompareGroup, string> = {
  NEW: "New in this PR",
  ALREADY: "Already there",
  FIXED: "Fixed by this PR",
};

export const EDITS_GROUP_LABELS: Record<HealthCompareGroup, string> = {
  NEW: "New in current edits",
  ALREADY: "Already there",
  FIXED: "Resolved in current edits",
};

const LABELS: Record<HealthCompareKind, Record<HealthCompareGroup, string>> = {
  DRAFT: GROUP_LABELS,
  PR: PR_GROUP_LABELS,
  EDITS: EDITS_GROUP_LABELS,
};

const labelsFor = (kind: HealthCompareKind) => LABELS[kind];

const SUMMARY_WORDS: Record<HealthCompareKind, { added: string; fixed: string }> = {
  DRAFT: { added: "new in my draft", fixed: "fixed in my draft" },
  PR: { added: "new in this PR", fixed: "fixed by this PR" },
  EDITS: { added: "new in current edits", fixed: "resolved in current edits" },
};

type CompareSide = Pick<HealthReportPage, "reportId" | "status"> & { checks?: HealthCheckResult[] };

function finishedChecks(checks: HealthCheckResult[] | undefined): Set<string> | null {
  if (!checks || checks.length === 0) {
    return null;
  }
  return new Set(checks.filter((check) => check.status === "COMPLETE").map((check) => check.code));
}

function comparableCodes(saved: CompareSide, draft: CompareSide, savedIds: HealthIssueIds, draftIds: HealthIssueIds) {
  const before = finishedChecks(saved.checks);
  const after = finishedChecks(draft.checks);
  const coded = [...savedIds.ids, ...draftIds.ids].every((entry) => typeof entry.code === "string");
  if (!before || !after || !coded) {
    return null;
  }
  const shared = new Set([...before].filter((code) => after.has(code)));
  const all = new Set([...(saved.checks ?? []), ...(draft.checks ?? [])].map((check) => check.code));
  return { shared, skipped: [...all].filter((code) => !shared.has(code)).sort() };
}

export function compareReports(
  saved: CompareSide,
  savedIds: HealthIssueIds,
  draft: CompareSide,
  draftIds: HealthIssueIds,
  kind: HealthCompareKind = "DRAFT",
): HealthComparison {
  const savedCodes = new Map(savedIds.ids.map((entry) => [entry.id, entry.code]));
  const draftCodes = new Map(draftIds.ids.map((entry) => [entry.id, entry.code]));
  const listsWhole = savedIds.complete && draftIds.complete;
  const perCheck = listsWhole ? comparableCodes(saved, draft, savedIds, draftIds) : null;
  const wholeReport = saved.status === "COMPLETE" && draft.status === "COMPLETE" && listsWhole;
  const canClaim = (code: string | undefined) => (perCheck ? code !== undefined && perCheck.shared.has(code) : wholeReport);
  const newIds = new Set<string>();
  const alreadyIds = new Set<string>();
  const savedCounts = new Map(savedIds.ids.map((entry) => [entry.id, entry.occurrences]));
  const draftCounts = new Map(draftIds.ids.map((entry) => [entry.id, entry.occurrences]));
  const grew = (id: string, code: string | undefined) => {
    const before = savedCounts.get(id);
    const after = draftCounts.get(id);
    return typeof before === "number" && typeof after === "number" && after > before && canClaim(code);
  };
  draftCodes.forEach((code, id) => {
    if (savedCodes.has(id)) {
      (grew(id, code) ? newIds : alreadyIds).add(id);
    } else if (canClaim(code)) {
      newIds.add(id);
    }
  });
  const comparedAnything = perCheck ? perCheck.shared.size > 0 : wholeReport;
  const fixedIds = comparedAnything
    ? new Set([...savedCodes].filter(([id, code]) => !draftCodes.has(id) && canClaim(code)).map(([id]) => id))
    : null;
  const notCompared = perCheck ? perCheck.skipped : [];
  const soFar = perCheck ? notCompared.length > 0 || perCheck.shared.size === 0 : !wholeReport;
  const ruleChanges =
    [...newIds].filter((id) => fromShapeRules(draftCodes.get(id))).length +
    [...(fixedIds ?? [])].filter((id) => fromShapeRules(savedCodes.get(id))).length;
  return { savedReportId: saved.reportId, draftReportId: draft.reportId, newIds, alreadyIds, fixedIds, soFar, notCompared, ruleChanges, kind };
}

export function groupOf(comparison: HealthComparison | null, issue: HealthIssue): HealthCompareGroup | null {
  if (!comparison) {
    return null;
  }
  if (comparison.newIds.has(issue.id)) {
    return "NEW";
  }
  return comparison.alreadyIds.has(issue.id) ? "ALREADY" : null;
}

export function groupLabel(comparison: HealthComparison | null, issue: HealthIssue): string | null {
  const group = groupOf(comparison, issue);
  return group ? labelsFor(comparison?.kind ?? "DRAFT")[group] : null;
}

const COMPARED_VERSIONS: Partial<Record<HealthCompareKind, string>> = {
  EDITS: "Compared: Last saved file \u2192 Current edits. Both versions use the same shape rules.",
  DRAFT: "Compared: Saved version \u2192 My draft. Each version is checked with the shape rules stored in its own copy.",
};

const SHARED_RULES_NOTE =
  "Compared: Last saved file with your current shape rules \u2192 Current edits. The same shape rules were used on both versions, so a difference comes only from your ontology edits.";

export const comparedVersions = (kind: HealthCompareKind, sharedRules = false): string | null =>
  kind === "EDITS" && sharedRules ? SHARED_RULES_NOTE : COMPARED_VERSIONS[kind] ?? null;

export function comparisonSummary(comparison: HealthComparison): string {
  if (!comparison.fixedIds) {
    return `${comparison.alreadyIds.size} already there · new and fixed not known until both checks finish`;
  }
  const words = SUMMARY_WORDS[comparison.kind];
  const parts = [
    `${comparison.newIds.size} ${words.added}`,
    `${comparison.alreadyIds.size} already there`,
    `${comparison.fixedIds.size} ${words.fixed}`,
  ];
  if (comparison.notCompared.length > 0) {
    parts.push(`not compared: ${comparison.notCompared.join(", ")} did not finish in both versions`);
  }
  return parts.join(" · ");
}
