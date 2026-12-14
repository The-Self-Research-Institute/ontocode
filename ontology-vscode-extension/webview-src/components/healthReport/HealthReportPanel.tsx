import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { HealthCheckChoice } from "../../hooks/useHealthCheckChoice";
import type { HealthPanelResize } from "../../hooks/useHealthPanelWidth";
import type { HealthIssue, HealthNavigationTarget, HealthScope } from "../../services/healthReportTypes";
import type { HealthComparison } from "../../utils/healthReportCompare";
import { formatCheckedAgo, isRunning, type HealthView } from "../../utils/healthReportState";
import HealthActionBar from "./HealthActionBar";
import HealthChecksScreen from "./HealthChecksScreen";
import HealthControlsDock from "./HealthControlsDock";
import HealthReportHeader from "./HealthReportHeader";
import HealthResults from "./HealthResults";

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
  shapes?: React.ReactNode;
  versionPicker?: React.ReactNode;
  checkLabel?: string;
}


export default function HealthReportPanel(props: HealthReportPanelProps) {
  const { view, now, draftMode, onClose, onCheck, onRetry, onStop, choice, onShowMore, onCode, onOpenTarget, scope, onScope, comparison, fixedIssues, onAddLabel, top = 0, resize, shapes } = props;
  const compared = scope !== "SAVED" && comparison && comparison.draftReportId === (view.kind === "report" ? view.report.reportId : null) ? comparison : null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const full = resize?.layout.full ?? false;
  const layout = full ? "full" : resize?.layout.docked ? "docked" : "drawer";
  const report = view.kind === "report" ? view : null;
  const page = report?.report ?? null;
  const terminal = !!page && !isRunning(page);
  const running = !!page && isRunning(page) && !report?.stale;
  const checkedAgo = page && terminal ? formatCheckedAgo(page.checkedAt, now) : null;
  const checks = view.kind === "error" ? view.checks : page?.checks ?? [];
  const [screen, setScreen] = useState<"results" | "checks">("results");
  const checksScreen = screen === "checks";
  const linkRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const returning = useRef(false);
  const canCheck = choice.picked.length > 0;
  const selected = `${choice.picked.length} of ${choice.codes.length} selected`;
  const linkable = !["idle", "unavailable", "noAccess"].includes(view.kind);
  const backToResults = useCallback(() => {
    returning.current = true;
    setScreen("results");
  }, []);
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
    scrollRef.current?.scrollTo?.({ top: 0 });
    if (checksScreen) {
      headingRef.current?.focus({ preventScroll: true });
    } else if (returning.current) {
      returning.current = false;
      linkRef.current?.focus();
    }
  }, [checksScreen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (checksScreen) {
          backToResults();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, checksScreen, backToResults]);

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
        draftMode={draftMode}
        scope={scope}
        checkedAgo={checkedAgo}
        headingRef={headingRef}
        onScope={onScope}
        onClose={onClose}
        full={full}
        checksScreen={checksScreen}
        selectedText={selected}
        onBack={backToResults}
      />
      <div ref={scrollRef} className="health-report-scroll flex-1 min-h-0 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
        {checksScreen ? (
          <HealthChecksScreen checks={checks} codes={choice.codes} picked={choice.picked} durations={choice.durations}
            running={running || view.kind === "starting"} onPick={choice.pick} onRetry={onRetry} />
        ) : (
          <HealthResults view={view} now={now} scope={scope} draftMode={draftMode} compared={compared} fixedIssues={fixedIssues} shapes={shapes}
            checksLink={linkable ? { label: `Checks ${choice.picked.length}/${choice.codes.length}`, selected, onClick: () => setScreen("checks"), linkRef } : undefined}
            onShowMore={onShowMore} onCode={onCode} onOpenTarget={openTarget} onAddLabel={onAddLabel} />
        )}
      </div>
      {!checksScreen && props.versionPicker && <HealthControlsDock>{props.versionPicker}</HealthControlsDock>}
      <HealthActionBar view={view} canCheck={canCheck} checksScreen={checksScreen} onCheck={onCheck} onStop={onStop} onDone={backToResults}
        checkLabel={props.checkLabel} />
    </div>,
    document.body,
  );
}
