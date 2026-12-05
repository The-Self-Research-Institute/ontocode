import React from "react";
import { X } from "lucide-react";
import type { HealthScope } from "../../services/healthReportTypes";
import { isRunning, type HealthView } from "../../utils/healthReportState";

interface HealthReportHeaderProps {
  view: HealthView;
  draftMode: boolean;
  scope: HealthScope;
  checkedAgo: string | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onScope: (scope: HealthScope) => void;
  onCheck: () => void;
  onClose: () => void;
}

function checkButton(view: HealthView): { label: string; primary: boolean } | null {
  switch (view.kind) {
    case "notChecked":
      return { label: "Check now", primary: true };
    case "error":
    case "expired":
      return { label: "Check again", primary: true };
    case "waiting":
    case "busy":
      return view.retryAt === null ? { label: "Check again", primary: true } : null;
    case "report":
      if (isRunning(view.report) && !view.stale) {
        return null;
      }
      return { label: "Check again", primary: view.stale };
    default:
      return null;
  }
}

export const chipStyle = (pressed: boolean): React.CSSProperties => ({
  borderColor: pressed ? "var(--accent)" : "var(--border)",
  background: pressed ? "var(--accent-tint)" : "var(--surface-1)",
  color: pressed ? "var(--hr-link)" : "var(--text-secondary)",
});

export default function HealthReportHeader(props: HealthReportHeaderProps) {
  const { view, draftMode, scope, checkedAgo, headingRef, onScope, onCheck, onClose } = props;
  const action = checkButton(view);
  return (
    <div className="px-3.5 pt-3.5 pb-2.5 border-b" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center gap-2">
        <h2 id="health-report-title" ref={headingRef} tabIndex={-1} className="m-0 text-base font-semibold outline-none">
          Health report
        </h2>
        <div className="flex-auto" />
        {action && (
          <button
            type="button"
            onClick={onCheck}
            className="rounded-md border px-2.5 py-1.5 text-[13px] font-medium min-h-[44px] sm:min-h-[32px]"
            style={action.primary
              ? { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" }
              : { background: "var(--surface-1)", borderColor: "var(--border)", color: "var(--hr-link)" }}
          >
            {action.label}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Health report"
          className="flex items-center justify-center rounded-md min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px]"
          style={{ color: "var(--text-secondary)" }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
        {scope === "PR" ? "This pull request" : scope === "DRAFT" ? "My draft" : "Saved version"}
        {checkedAgo ? ` · ${checkedAgo}` : ""}
      </div>
      {draftMode && scope !== "PR" && (
        <div className="mt-2 flex gap-1" role="group" aria-label="Which version to check">
          {(["SAVED", "DRAFT"] as HealthScope[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              onClick={() => onScope(value)}
              className="rounded-md border px-2.5 py-1 text-[13px] font-medium min-h-[44px] sm:min-h-[30px]"
              style={chipStyle(scope === value)}
            >
              {value === "SAVED" ? "Saved version" : "My draft"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
