import React from "react";
import type { HealthSummary } from "../../services/healthReportService";

export function summaryText(summary: HealthSummary): { label: string; title: string; tone: string } {
  const errors = summary.errors ?? 0;
  const total = errors + summary.warnings + summary.info;
  const parts = [
    errors > 0 ? `${errors} ${errors === 1 ? "error" : "errors"}` : null,
    summary.warnings > 0 ? `${summary.warnings} ${summary.warnings === 1 ? "warning" : "warnings"}` : null,
    summary.info > 0 ? `${summary.info} info` : null,
  ].filter(Boolean).join(", ");
  if (summary.status === "PENDING" || summary.status === "RUNNING") {
    return { label: "Health · checking…", title: "Checking the saved version", tone: "var(--accent)" };
  }
  if (summary.status === "FAILED") {
    return { label: "Health · couldn't check", title: "The last check did not finish", tone: "var(--error)" };
  }
  const tone = errors > 0 ? "var(--error)" : summary.warnings > 0 ? "var(--warning)" : total > 0 ? "var(--info)" : "var(--success)";
  if (summary.status === "INCOMPLETE") {
    if (!total) {
      return { label: "Health · incomplete", title: "Some checks did not finish", tone: "var(--warning)" };
    }
    return { label: `Health · ${total} (partial)`, title: `Not every check ran or finished. Found: ${parts || "nothing"}`, tone };
  }
  return total === 0
    ? { label: "Health · no problems", title: "All checks finished on the saved version", tone }
    : { label: `Health · ${total}`, title: `Saved version: ${parts}`, tone };
}

export default function LibraryHealthBadge({ summary, onOpen }: { summary?: HealthSummary; onOpen: () => void }) {
  if (!summary) {
    return null;
  }
  const text = summaryText(summary);
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      title={text.title}
      aria-label={`${text.label}. ${text.title}. Open this file`}
      className="mb-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium"
      style={{ borderColor: "var(--border)", color: "var(--text-secondary)", background: "var(--surface-1)" }}
    >
      <span aria-hidden="true" className="inline-block w-2 h-2 rounded-full" style={{ background: text.tone }} />
      {text.label}
    </button>
  );
}
