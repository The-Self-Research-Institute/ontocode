import React from "react";
import type { HealthCheckResult } from "../../services/healthReportTypes";
import { estimateText, QUICK_CHECK_MS } from "../../utils/healthCheckChoice";
import { canRetryCheck, checkName, checkStatusText, isNotPicked } from "../../utils/healthReportLabels";

const statusColor = (check: HealthCheckResult): string => {
  if (check.status === "COMPLETE") {
    return "var(--hr-ok-text)";
  }
  if (check.status === "PENDING" || check.status === "RUNNING" || isNotPicked(check)) {
    return "var(--text-secondary)";
  }
  if (check.status === "FAILED") {
    return "var(--hr-err-text)";
  }
  return "var(--hr-warn-text)";
};

interface HealthChecksListProps {
  checks: HealthCheckResult[];
  codes: string[];
  picked: string[];
  durations: Record<string, number>;
  running: boolean;
  defaultOpen: boolean;
  onPick: (codes: string[]) => void;
  onRetry: (code: string) => void;
}

const LINK = "font-medium hover:underline disabled:opacity-50 disabled:no-underline min-h-[44px] sm:min-h-0";

export default function HealthChecksList(props: HealthChecksListProps) {
  const { checks, codes, picked, durations, running, defaultOpen, onPick, onRetry } = props;
  const quick = codes.filter((code) => typeof durations[code] === "number" && durations[code] < QUICK_CHECK_MS);
  const toggle = (code: string) => onPick(picked.includes(code) ? picked.filter((item) => item !== code) : [...picked, code]);

  return (
    <details open={defaultOpen} className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
      <summary className="cursor-pointer min-h-[44px] sm:min-h-[32px] flex items-center" style={{ color: "var(--text-primary)" }}>
        Health checks to run · {picked.length} of {codes.length} selected
      </summary>
      <div className="flex flex-wrap gap-x-3 mb-1" role="group" aria-label="Pick checks">
        <button type="button" className={LINK} style={{ color: "var(--hr-link)" }} disabled={running} onClick={() => onPick(codes)}>
          All
        </button>
        <button type="button" className={LINK} style={{ color: "var(--hr-link)" }} disabled={running || quick.length === 0}
          title={quick.length === 0 ? "Run a check once to see how long each one takes." : "Checks that took under 10 seconds last time."}
          onClick={() => onPick(quick)}>
          Quick only
        </button>
        <button type="button" className={LINK} style={{ color: "var(--hr-link)" }} disabled={running} onClick={() => onPick([])}>
          None
        </button>
      </div>
      <ul className="m-0 p-0 list-none flex flex-col gap-1">
        {codes.map((code) => {
          const check = checks.find((item) => item.code === code);
          const estimate = estimateText(durations[code]);
          return (
            <li key={code} className="flex flex-wrap items-center gap-x-2">
              <label className="flex-auto flex items-center gap-2 min-h-[44px] sm:min-h-[24px] cursor-pointer">
                <input type="checkbox" checked={picked.includes(code)} disabled={running} onChange={() => toggle(code)} />
                <span style={{ color: "var(--text-primary)" }}>{checkName(code)}</span>
                {estimate && <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>{estimate}</span>}
              </label>
              {check && (
                <span className="font-semibold" style={{ color: statusColor(check) }}>
                  {checkStatusText(check)}
                </span>
              )}
              {check && !running && canRetryCheck(check) && (
                <button type="button" className={LINK} style={{ color: "var(--hr-link)" }} onClick={() => onRetry(code)}
                  aria-label={`Retry ${checkName(code)}`}>
                  Retry
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {picked.length === 0 && <div className="mt-1" role="status">Pick at least one check.</div>}
    </details>
  );
}
