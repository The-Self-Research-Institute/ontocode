import type { HealthIssueIds } from "../services/healthReportService";
import type { HealthIssue, HealthReportPage } from "../services/healthReportTypes";

export type HealthCompareGroup = "NEW" | "ALREADY" | "FIXED";

export type HealthCompareKind = "DRAFT" | "PR";

export interface HealthComparison {
  savedReportId: string;
  draftReportId: string;
  newIds: Set<string>;
  alreadyIds: Set<string>;
  fixedIds: Set<string> | null;
  soFar: boolean;
  kind: HealthCompareKind;
}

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

const labelsFor = (kind: HealthCompareKind) => (kind === "PR" ? PR_GROUP_LABELS : GROUP_LABELS);

const SUMMARY_WORDS: Record<HealthCompareKind, { added: string; fixed: string }> = {
  DRAFT: { added: "new in my draft", fixed: "fixed in my draft" },
  PR: { added: "new in this PR", fixed: "fixed by this PR" },
};

export function compareReports(
  saved: Pick<HealthReportPage, "reportId" | "status">,
  savedIds: HealthIssueIds,
  draft: Pick<HealthReportPage, "reportId" | "status">,
  draftIds: HealthIssueIds,
  kind: HealthCompareKind = "DRAFT",
): HealthComparison {
  const savedSet = new Set(savedIds.ids.map((entry) => entry.id));
  const draftSet = new Set(draftIds.ids.map((entry) => entry.id));
  const complete = saved.status === "COMPLETE" && draft.status === "COMPLETE" && savedIds.complete && draftIds.complete;
  const newIds = new Set<string>();
  const alreadyIds = new Set<string>();
  draftSet.forEach((id) => {
    if (savedSet.has(id)) {
      alreadyIds.add(id);
    } else if (complete) {
      newIds.add(id);
    }
  });
  const fixedIds = complete ? new Set([...savedSet].filter((id) => !draftSet.has(id))) : null;
  return { savedReportId: saved.reportId, draftReportId: draft.reportId, newIds, alreadyIds, fixedIds, soFar: !complete, kind };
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

export function comparisonSummary(comparison: HealthComparison): string {
  if (!comparison.fixedIds) {
    return `${comparison.alreadyIds.size} already there · new and fixed not known until both checks finish`;
  }
  const words = SUMMARY_WORDS[comparison.kind];
  return [
    `${comparison.newIds.size} ${words.added}`,
    `${comparison.alreadyIds.size} already there`,
    `${comparison.fixedIds.size} ${words.fixed}`,
  ].join(" · ");
}
