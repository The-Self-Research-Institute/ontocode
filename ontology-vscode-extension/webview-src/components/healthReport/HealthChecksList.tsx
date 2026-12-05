import React from "react";
import type { HealthCheckResult } from "../../services/healthReportTypes";
import { checkName, checkStatusText } from "../../utils/healthReportLabels";

const statusColor = (check: HealthCheckResult): string => {
  if (check.status === "COMPLETE") {
    return "var(--hr-ok-text)";
  }
  if (check.status === "PENDING" || check.status === "RUNNING") {
    return "var(--text-secondary)";
  }
  if (check.status === "FAILED") {
    return "var(--hr-err-text)";
  }
  return "var(--hr-warn-text)";
};

export default function HealthChecksList({ checks, defaultOpen }: { checks: HealthCheckResult[]; defaultOpen: boolean }) {
  if (checks.length === 0) {
    return null;
  }
  return (
    <details open={defaultOpen} className="text-[13px]" style={{ color: "var(--text-secondary)" }}>
      <summary className="cursor-pointer min-h-[44px] sm:min-h-[32px] flex items-center" style={{ color: "var(--text-primary)" }}>
        What was checked
      </summary>
      <ul className="m-0 p-0 list-none flex flex-col gap-1">
        {checks.map((check) => (
          <li key={check.code} className="flex gap-2">
            <span className="flex-auto">{checkName(check.code)}</span>
            <span className="font-semibold" style={{ color: statusColor(check) }}>
              {checkStatusText(check)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
