import React, { useState } from "react";
import type { HealthIssue, HealthNavigationTarget } from "../../services/healthReportTypes";
import { statusChipStyle } from "./HealthFindingRow";
import { issueTitle, openLabel, severityWord, shaclCheckWord, shaclDetail } from "../../utils/healthReportLabels";

interface HealthShapeItemCardProps {
  issues: HealthIssue[];
  dimmed: boolean;
  statusOf: (issue: HealthIssue) => string | null;
  onOpenTarget?: (target: HealthNavigationTarget) => Promise<boolean>;
}

const PILL: Record<string, React.CSSProperties> = {
  ERROR: { background: "var(--hr-err-bg)", color: "var(--hr-err-text)" },
  WARNING: { background: "var(--hr-warn-bg)", color: "var(--hr-warn-text)" },
  INFO: { background: "var(--hr-info-bg)", color: "var(--hr-info-text)" },
};

const actionStyle: React.CSSProperties = { borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" };

export default function HealthShapeItemCard({ issues, dimmed, statusOf, onOpenTarget }: HealthShapeItemCardProps) {
  const [state, setState] = useState<"idle" | "opening" | "unavailable">("idle");
  const first = issues[0];
  const title = issueTitle(first);
  const bar = issues.some((issue) => issue.severity === "ERROR") ? "var(--hr-err-text)" : issues.some((issue) => issue.severity === "WARNING") ? "var(--hr-warn-text)" : "var(--hr-info-text)";
  const allFixed = issues.every((issue) => statusOf(issue)?.startsWith("Fixed"));

  const open = async () => {
    if (!onOpenTarget) {
      return;
    }
    setState("opening");
    try {
      setState((await onOpenTarget(first.navigationTarget)) ? "idle" : "unavailable");
    } catch {
      setState("unavailable");
    }
  };

  return (
    <li className="health-finding col-span-full rounded-lg border px-3 py-2.5" style={{ opacity: dimmed || allFixed ? 0.6 : 1, borderLeftWidth: 4, borderLeftColor: allFixed ? "var(--hr-ok-text)" : bar }}>
      <div className="font-semibold" style={{ color: "var(--text-primary)", overflowWrap: "anywhere" }}>
        {title.name}{" "}
        <span className="font-normal text-xs" style={{ color: "var(--text-tertiary)" }}>{title.kind}</span>
      </div>
      <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{issues.length} problems</div>
      <ul className="m-0 mt-1 list-none p-0">
        {issues.map((issue) => {
          const status = statusOf(issue);
          const check = shaclCheckWord(issue);
          const detail = shaclDetail(issue);
          return (
            <li key={issue.id} className="border-t py-2 first:border-t-0" style={{ borderColor: "var(--border)", opacity: status?.startsWith("Fixed") ? 0.65 : 1 }}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold px-2 py-px rounded-full" style={PILL[issue.severity] ?? PILL.INFO}>
                  {severityWord(issue.severity)}
                </span>
                {check && <span className="text-xs font-medium" style={{ color: "var(--hr-warn-text)" }}>{check}</span>}
                {status && <span className="rounded-full px-2 py-px text-xs font-semibold" style={statusChipStyle(status)}>{status}</span>}
              </div>
              <div className="mt-0.5 text-[13px]" style={{ color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{issue.message}</div>
              {detail && <div className="mt-0.5 text-xs" style={{ color: "var(--text-tertiary)", overflowWrap: "anywhere" }}>{detail}</div>}
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {onOpenTarget && first.navigationTarget.type !== "NONE" && (
          <button
            type="button"
            onClick={() => void open()}
            disabled={state === "opening"}
            className="health-report-action rounded-md border px-2.5 py-1.5 text-[13px] min-h-[44px] sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-60"
            style={actionStyle}
          >
            {state === "opening" ? "Opening…" : openLabel(first)}
          </button>
        )}
        {state === "unavailable" && (
          <span role="status" className="text-xs" style={{ color: "var(--text-tertiary)" }}>Item unavailable in this view</span>
        )}
      </div>
    </li>
  );
}
