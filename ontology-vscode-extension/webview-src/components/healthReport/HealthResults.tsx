import React from "react";
import type { HealthIssue, HealthNavigationTarget, HealthScope } from "../../services/healthReportTypes";
import { comparedVersions, comparisonSummary, EDITS_GROUP_LABELS, GROUP_LABELS, PR_GROUP_LABELS, type HealthComparison } from "../../utils/healthReportCompare";
import { isRunning, totalFound, type HealthView } from "../../utils/healthReportState";
import HealthFindingRow from "./HealthFindingRow";
import HealthFindingsList from "./HealthFindingsList";
import HealthStatusMessage, { type ChecksLink } from "./HealthStatusMessage";
import HealthSummaryTiles from "./HealthSummaryTiles";

interface HealthResultsProps {
  view: HealthView;
  now: number;
  scope: HealthScope;
  draftMode: boolean;
  compared: HealthComparison | null;
  fixedIssues: HealthIssue[];
  shapes?: React.ReactNode;
  checksLink?: ChecksLink;
  onShowMore: () => void;
  onCode: (code: string | null) => void;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
  onAddLabel?: (issue: HealthIssue, label: string, language: string) => Promise<void>;
}

export default function HealthResults(props: HealthResultsProps) {
  const { view, now, scope, draftMode, compared, fixedIssues, shapes, checksLink, onShowMore, onCode, onOpenTarget, onAddLabel } = props;
  const fixedLabel = scope === "PR" ? PR_GROUP_LABELS.FIXED : scope === "EDITS" ? EDITS_GROUP_LABELS.FIXED : GROUP_LABELS.FIXED;
  const report = view.kind === "report" ? view : null;
  const page = report?.report ?? null;
  const terminal = !!page && !isRunning(page);
  const soFar = page?.status === "INCOMPLETE" ? " (partial)" : "";
  const total = page ? totalFound(page) : 0;
  return (
    <>
      {draftMode && scope !== "PR" && (
        <div className="rounded-lg px-3 py-2 text-[13px]" style={{ background: "var(--hr-info-bg)" }}>
          {scope === "DRAFT"
            ? "This report checks your private draft. Only you can see it."
            : "You are editing a private draft. This report checks the saved version; your draft edits appear here after they are published."}
        </div>
      )}
      {scope === "EDITS" && (
        <div className="rounded-lg px-3 py-2 text-[13px]" style={{ background: "var(--hr-info-bg)" }}>
          This report checks a snapshot of your unsaved edits. Your saved file is unchanged until you save. Imports are checked as last saved.
        </div>
      )}
      {compared && (
        <div role="status" className="flex flex-col gap-0.5">
          {comparedVersions(compared.kind, compared.sharedRules) && (
            <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{comparedVersions(compared.kind, compared.sharedRules)}</div>
          )}
          <div className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
            {comparisonSummary(compared)}
          </div>
        </div>
      )}
      <HealthStatusMessage view={view} now={now} scope={scope} checksLink={checksLink} />
      {page && terminal && !report?.stale && <HealthSummaryTiles page={page} />}
      {shapes}
      {report?.stale && report.issues.length > 0 && (
        <div className="text-xs font-semibold" style={{ color: "var(--text-tertiary)" }}>
          From the earlier check
        </div>
      )}
      {report && page && (
        <HealthFindingsList
          issues={report.issues}
          groups={page.groups ?? []}
          code={report.code}
          total={total}
          stale={report.stale}
          settled={terminal}
          soFar={soFar}
          draftMode={draftMode}
          compared={compared}
          nextCursor={report.nextCursor}
          onShowMore={onShowMore}
          onCode={onCode}
          onOpenTarget={onOpenTarget}
          onAddLabel={onAddLabel}
        />
      )}
      {report?.loadingRows && (
        <div role="status" className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
          Loading findings…
        </div>
      )}
      {compared?.fixedIds && compared.fixedIds.size > 0 && (
        <section aria-label={fixedLabel} className="flex flex-col gap-2">
          <h3 className="m-0 text-[13px] font-semibold" style={{ color: "var(--hr-ok-text)" }}>
            {fixedLabel} ({compared.fixedIds.size})
          </h3>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {fixedIssues.map((issue) => (
              <HealthFindingRow key={issue.id} issue={issue} dimmed draftMode={draftMode} group={fixedLabel} onOpenTarget={onOpenTarget} />
            ))}
          </ul>
          {fixedIssues.length < compared.fixedIds.size && (
            <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              {scope === "PR"
                ? "They were found in the version this pull request started from."
                : `${compared.fixedIds.size - fixedIssues.length} more are listed in the saved version.`}
            </div>
          )}
        </section>
      )}
    </>
  );
}
