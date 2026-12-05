import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { HEALTH_SEVERITIES, type HealthIssue, type HealthNavigationTarget, type HealthScope, type HealthSeverity } from "../../services/healthReportTypes";
import { comparisonSummary, groupLabel, GROUP_LABELS, PR_GROUP_LABELS, type HealthComparison } from "../../utils/healthReportCompare";
import { severityWord } from "../../utils/healthReportLabels";
import { formatCheckedAgo, isRunning, severityCount, totalFound, type HealthView } from "../../utils/healthReportState";
import HealthChecksList from "./HealthChecksList";
import HealthFindingRow from "./HealthFindingRow";
import HealthReportHeader, { chipStyle } from "./HealthReportHeader";
import HealthStatusMessage from "./HealthStatusMessage";

interface HealthReportPanelProps {
  view: HealthView;
  now: number;
  draftMode: boolean;
  onClose: () => void;
  onCheck: () => void;
  onShowMore: () => void;
  onSeverity: (severity: HealthSeverity | null) => void;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
  scope: HealthScope;
  onScope: (scope: HealthScope) => void;
  comparison: HealthComparison | null;
  fixedIssues: HealthIssue[];
  onAddLabel?: (issue: HealthIssue, label: string, language: string) => Promise<void>;
  top?: number;
  footer?: React.ReactNode;
}


export default function HealthReportPanel(props: HealthReportPanelProps) {
  const { view, now, draftMode, onClose, onCheck, onShowMore, onSeverity, onOpenTarget, scope, onScope, comparison, fixedIssues, onAddLabel, top = 0, footer } = props;
  const compared = scope !== "SAVED" && comparison && comparison.draftReportId === (view.kind === "report" ? view.report.reportId : null) ? comparison : null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fixedLabel = scope === "PR" ? PR_GROUP_LABELS.FIXED : GROUP_LABELS.FIXED;
  const report = view.kind === "report" ? view : null;
  const page = report?.report ?? null;
  const terminal = !!page && !isRunning(page);
  const incomplete = page?.status === "INCOMPLETE";
  const soFar = incomplete ? " so far" : "";
  const total = page ? totalFound(page) : 0;
  const shownTotal = page && report?.severity ? severityCount(page, report.severity) : total;
  const checkedAgo = page && terminal ? formatCheckedAgo(page.checkedAt, now) : null;
  const checks = view.kind === "error" ? view.checks : page?.checks ?? [];

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chips: Array<{ severity: HealthSeverity | null; label: string }> = page && terminal && !report?.stale && total > 0
    ? [
        { severity: null, label: `All ${total}${soFar}` },
        ...HEALTH_SEVERITIES.filter((severity) => severityCount(page, severity) > 0).map((severity) => {
          const count = severityCount(page, severity);
          return { severity, label: `${count} ${severityWord(severity, count)}` };
        }),
      ]
    : [];

  return createPortal(
    <div
      id="health-report-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="health-report-title"
      className="health-report fixed right-0 z-50 flex w-full sm:w-[420px] flex-col border-l shadow-xl text-sm"
      style={{ top, height: `calc(100% - ${top}px)`, background: "var(--surface-1)", color: "var(--text-primary)", borderColor: "var(--border)" }}
    >
      <HealthReportHeader
        view={view}
        draftMode={draftMode}
        scope={scope}
        checkedAgo={checkedAgo}
        headingRef={headingRef}
        onScope={onScope}
        onCheck={onCheck}
        onClose={onClose}
      />
      <div className="flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
        {draftMode && scope !== "PR" && (
          <div className="rounded-lg px-3 py-2 text-[13px]" style={{ background: "var(--hr-info-bg)" }}>
            {scope === "DRAFT"
              ? "This report checks your private draft. Only you can see it."
              : "You are editing a private draft. This report checks the saved version; your draft edits appear here after they are published."}
          </div>
        )}
        {compared && (
          <div role="status" className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
            {comparisonSummary(compared)}
          </div>
        )}
        <HealthStatusMessage view={view} now={now} scope={scope} />
        {chips.length > 1 && (
          <div role="group" aria-label="Filter by severity" className="flex flex-wrap gap-1.5">
            {chips.map((chip) => {
              const pressed = (report?.severity ?? null) === chip.severity;
              return (
                <button
                  key={chip.severity ?? "ALL"}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => onSeverity(chip.severity)}
                  className="rounded-full border px-2.5 py-1.5 text-[13px] font-semibold min-h-[44px] sm:min-h-0"
                  style={chipStyle(pressed)}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}
        {report?.stale && report.issues.length > 0 && (
          <div className="text-xs font-semibold" style={{ color: "var(--text-tertiary)" }}>
            From the earlier check
          </div>
        )}
        {report && report.issues.length > 0 && (
          <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-label="Findings">
            {report.issues.map((issue) => (
              <HealthFindingRow
                key={issue.id}
                issue={issue}
                dimmed={report.stale}
                draftMode={draftMode}
                group={groupLabel(compared, issue)}
                onOpenTarget={onOpenTarget}
                onAddLabel={onAddLabel}
              />
            ))}
          </ul>
        )}
        {report?.loadingRows && (
          <div role="status" className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            Loading findings…
          </div>
        )}
        {report && terminal && !report.stale && report.issues.length > 0 && (
          <div className="flex items-center gap-2 text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            <span>
              Showing {report.issues.length} of {shownTotal}
              {soFar}
            </span>
            {report.nextCursor && (
              <button
                type="button"
                onClick={onShowMore}
                className="ml-auto rounded-md border px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px]"
                style={{ borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" }}
              >
                Show more
              </button>
            )}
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
        <HealthChecksList checks={checks} defaultOpen={incomplete || (!!page && isRunning(page))} />
        {footer}
      </div>
    </div>,
    document.body,
  );
}
