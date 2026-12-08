import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { HealthCheckChoice } from "../../hooks/useHealthCheckChoice";
import type { HealthPanelResize } from "../../hooks/useHealthPanelWidth";
import type { HealthIssue, HealthNavigationTarget, HealthScope } from "../../services/healthReportTypes";
import { comparisonSummary, GROUP_LABELS, PR_GROUP_LABELS, type HealthComparison } from "../../utils/healthReportCompare";
import { formatCheckedAgo, isRunning, totalFound, type HealthView } from "../../utils/healthReportState";
import HealthChecksList from "./HealthChecksList";
import HealthFindingRow from "./HealthFindingRow";
import HealthSummaryTiles from "./HealthSummaryTiles";
import HealthFindingsList from "./HealthFindingsList";
import HealthReportHeader from "./HealthReportHeader";
import HealthStatusMessage from "./HealthStatusMessage";

interface HealthReportPanelProps {
  view: HealthView;
  now: number;
  draftMode: boolean;
  onClose: () => void;
  onCheck: () => void;
  onRetry: (code: string) => void;
  onStop: () => void;
  choice: HealthCheckChoice;
  onShowMore: () => void;
  onCode: (code: string | null) => void;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
  scope: HealthScope;
  onScope: (scope: HealthScope) => void;
  comparison: HealthComparison | null;
  fixedIssues: HealthIssue[];
  onAddLabel?: (issue: HealthIssue, label: string, language: string) => Promise<void>;
  top?: number;
  resize?: HealthPanelResize;
  footer?: React.ReactNode;
}


export default function HealthReportPanel(props: HealthReportPanelProps) {
  const { view, now, draftMode, onClose, onCheck, onRetry, onStop, choice, onShowMore, onCode, onOpenTarget, scope, onScope, comparison, fixedIssues, onAddLabel, top = 0, resize, footer } = props;
  const compared = scope !== "SAVED" && comparison && comparison.draftReportId === (view.kind === "report" ? view.report.reportId : null) ? comparison : null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const full = resize?.layout.full ?? false;
  const layout = full ? "full" : resize?.layout.docked ? "docked" : "drawer";
  const fixedLabel = scope === "PR" ? PR_GROUP_LABELS.FIXED : GROUP_LABELS.FIXED;
  const report = view.kind === "report" ? view : null;
  const page = report?.report ?? null;
  const terminal = !!page && !isRunning(page);
  const incomplete = page?.status === "INCOMPLETE";
  const soFar = incomplete ? " (partial)" : "";
  const running = !!page && isRunning(page) && !report?.stale;
  const total = page ? totalFound(page) : 0;
  const checkedAgo = page && terminal ? formatCheckedAgo(page.checkedAt, now) : null;
  const checks = view.kind === "error" ? view.checks : page?.checks ?? [];
  const openTarget = onOpenTarget && (async (target: HealthNavigationTarget) => {
    const panel = panelRef.current;
    const opened = await onOpenTarget(target);
    if (opened && panel?.isConnected && panel.dataset.layout === "full") {
      onClose();
    }
    return opened;
  });

  useEffect(() => {
    if (!panelRef.current?.contains(document.activeElement)) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [full]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      id="health-report-panel"
      ref={panelRef}
      data-layout={layout}
      role="dialog"
      aria-modal={full}
      aria-labelledby="health-report-title"
      className={`health-report health-report-panel fixed right-0 z-50 flex flex-col border-l text-sm ${resize ? "" : "w-full sm:w-[420px]"}`}
      style={{
        top: full ? 0 : top,
        height: full ? "100%" : `calc(100% - ${top}px)`,
        width: resize ? (full ? "100%" : "var(--health-panel-width)") : undefined,
      }}
      onKeyDown={(event) => {
        if (!full || event.key !== "Tab") {
          return;
        }
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex='0']",
        )).filter((control) => control.getClientRects().length > 0);
        const first = controls[0];
        const last = controls.at(-1);
        const active = document.activeElement;
        if (event.shiftKey ? active === first || active === headingRef.current : active === last) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }}
    >
      {resize && !resize.layout.full && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize health report"
          aria-valuemin={resize.layout.min}
          aria-valuemax={resize.layout.max}
          aria-valuenow={resize.layout.width}
          tabIndex={0}
          title="Drag to resize. Double-click to reset."
          className="health-resize-handle"
          {...resize.handle}
        />
      )}
      <HealthReportHeader
        view={view}
        draftMode={draftMode}
        scope={scope}
        checkedAgo={checkedAgo}
        headingRef={headingRef}
        onScope={onScope}
        onCheck={onCheck}
        onStop={onStop}
        canCheck={choice.picked.length > 0}
        onClose={onClose}
        full={full}
      />
      <div className="health-report-scroll flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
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
        {page && terminal && !report?.stale && <HealthSummaryTiles page={page} />}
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
            onOpenTarget={openTarget}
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
                <HealthFindingRow key={issue.id} issue={issue} dimmed draftMode={draftMode} group={fixedLabel} onOpenTarget={openTarget} />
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
        <HealthChecksList checks={checks} codes={choice.codes} picked={choice.picked} durations={choice.durations}
          running={running || view.kind === "starting"} defaultOpen={incomplete || running || view.kind === "notChecked"}
          onPick={choice.pick} onRetry={onRetry} />
        {footer}
      </div>
    </div>,
    document.body,
  );
}
