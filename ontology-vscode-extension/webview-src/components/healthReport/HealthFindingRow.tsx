import React, { useState } from "react";
import type { HealthIssue, HealthNavigationTarget } from "../../services/healthReportTypes";
import { issueName, issueTitle, openLabel, severityWord, shaclCheckWord, shaclDetail } from "../../utils/healthReportLabels";
import HealthLabelFix from "./HealthLabelFix";

interface HealthFindingRowProps {
  issue: HealthIssue;
  dimmed: boolean;
  draftMode: boolean;
  group?: string | null;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
  onAddLabel?: (issue: HealthIssue, label: string, language: string) => Promise<void>;
}

const PILL: Record<string, React.CSSProperties> = {
  ERROR: { background: "var(--hr-err-bg)", color: "var(--hr-err-text)" },
  WARNING: { background: "var(--hr-warn-bg)", color: "var(--hr-warn-text)" },
  INFO: { background: "var(--hr-info-bg)", color: "var(--hr-info-text)" },
};

const BAR: Record<string, string> = { ERROR: "var(--hr-err-text)", WARNING: "var(--hr-warn-text)", INFO: "var(--hr-info-text)" };

export const statusChipStyle = (status: string): React.CSSProperties =>
  status.startsWith("Fixed")
    ? { background: "var(--hr-ok-bg)", color: "var(--hr-ok-text)" }
    : status.startsWith("New")
      ? { background: "var(--hr-info-bg)", color: "var(--hr-info-text)" }
      : { background: "var(--surface-2, var(--surface-1))", color: "var(--text-secondary)" };

const actionStyle: React.CSSProperties = {
  borderColor: "var(--border)",
  background: "var(--surface-1)",
  color: "var(--hr-link)",
};

export const canFixIssue = (issue: HealthIssue): boolean =>
  issue.fixAvailable === true && issue.code === "MISSING_LABEL" && issue.navigationTarget.type === "ENTITY";

export default function HealthFindingRow({ issue, dimmed, draftMode, group, onOpenTarget, onAddLabel }: HealthFindingRowProps) {
  const [state, setState] = useState<"idle" | "opening" | "unavailable">("idle");
  const [fixing, setFixing] = useState(false);
  const [fixed, setFixed] = useState(false);
  const title = issueTitle(issue);
  const target = issue.navigationTarget;
  const detail = shaclDetail(issue);
  const checkWord = shaclCheckWord(issue);
  const showFix = !!onAddLabel && !dimmed && !fixed && canFixIssue(issue);
  const inUnsavedCopy = !fixed && issue.fixUnavailableReason === "LABEL_IN_UNSAVED_COPY";

  const open = async () => {
    if (!onOpenTarget) {
      return;
    }
    setState("opening");
    try {
      const ok = await onOpenTarget(target);
      setState(ok ? "idle" : "unavailable");
    } catch {
      setState("unavailable");
    }
  };

  const save = async (label: string, language: string) => {
    if (!onAddLabel) {
      return;
    }
    await onAddLabel(issue, label, language);
    setFixing(false);
    setFixed(true);
  };

  return (
    <li className="health-finding rounded-lg border px-3 py-2.5" style={{ opacity: dimmed ? 0.6 : 1, borderLeftWidth: 4, borderLeftColor: BAR[issue.severity] ?? BAR.INFO }}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-bold px-2 py-px rounded-full" style={PILL[issue.severity] ?? PILL.INFO}>
          {severityWord(issue.severity)}
        </span>
        <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          {issueName(issue.code)}
        </span>
        {group && (
          <span className="rounded-full px-2 py-px text-xs font-semibold" style={statusChipStyle(group)}>{group}</span>
        )}
      </div>
      <div className="mt-1.5 font-semibold" style={{ color: "var(--text-primary)", overflowWrap: "anywhere" }}>
        {title.name}{" "}
        <span className="font-normal text-xs" style={{ color: "var(--text-tertiary)" }}>
          {title.kind}
        </span>
      </div>
      <div className="mt-0.5 text-[13px]" style={{ color: "var(--text-secondary)", overflowWrap: "anywhere" }}>
        {issue.message}
      </div>
      {checkWord && (
        <div className="mt-1 text-xs font-medium" style={{ color: "var(--hr-warn-text)" }}>
          Check failed: {checkWord}
        </div>
      )}
      {detail && (
        <div className="mt-0.5 text-xs" style={{ color: "var(--text-tertiary)", overflowWrap: "anywhere" }}>
          {detail}
        </div>
      )}
      {fixing && target.type === "ENTITY" ? (
        <HealthLabelFix entityIri={target.entityIri} onSave={save} onCancel={() => setFixing(false)} />
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {onOpenTarget && target.type !== "NONE" && (
            <button
              type="button"
              onClick={() => void open()}
              disabled={state === "opening"}
              className="health-report-action rounded-md border px-2.5 py-1.5 text-[13px] min-h-[44px] sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-60"
              style={actionStyle}
            >
              {state === "opening" ? "Opening…" : openLabel(issue)}
            </button>
          )}
          {showFix && (
            <button
              type="button"
              onClick={() => setFixing(true)}
              className="health-report-action rounded-md border px-2.5 py-1.5 text-[13px] min-h-[44px] sm:min-h-0"
              style={actionStyle}
            >
              Add label
            </button>
          )}
          {inUnsavedCopy && (
            <span role="status" className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Label added in your working copy. Save to update the report.
            </span>
          )}
          {fixed && (
            <span role="status" className="text-xs font-semibold" style={{ color: "var(--hr-ok-text)" }}>
              {draftMode ? "Added in your draft" : "Label added"}
            </span>
          )}
          {state === "unavailable" && (
            <span role="status" className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              Item unavailable in this view
            </span>
          )}
        </div>
      )}
    </li>
  );
}
