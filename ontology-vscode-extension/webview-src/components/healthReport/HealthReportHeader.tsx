import React from "react";
import { ArrowLeft, X } from "lucide-react";
import type { HealthScope } from "../../services/healthReportTypes";

interface HealthReportHeaderProps {
  draftMode: boolean;
  scope: HealthScope;
  checkedAgo: string | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onScope: (scope: HealthScope) => void;
  onClose: () => void;
  full?: boolean;
  checksScreen?: boolean;
  selectedText?: string;
  onBack?: () => void;
}

export const chipStyle = (pressed: boolean): React.CSSProperties => ({
  borderColor: pressed ? "var(--accent)" : "var(--border)",
  background: pressed ? "var(--accent-tint)" : "var(--surface-1)",
  color: pressed ? "var(--hr-link)" : "var(--text-secondary)",
});

export default function HealthReportHeader(props: HealthReportHeaderProps) {
  const { draftMode, scope, checkedAgo, headingRef, onScope, onClose, full, checksScreen, selectedText, onBack } = props;
  const goBack = checksScreen ? onBack : full ? onClose : undefined;
  return (
    <header className="health-report-header px-3.5 pt-3.5 pb-2.5 border-b shrink-0" style={{ borderColor: "var(--border)" }}>
      <div className="flex flex-wrap items-center gap-2">
        {goBack && (
          <button type="button" onClick={goBack} aria-label={checksScreen ? "Back to Health report" : "Back to workspace"}
            className="health-report-action flex items-center gap-1 rounded-md min-h-[44px] px-2">
            <ArrowLeft size={16} aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Back</span>
          </button>
        )}
        <div className="grow basis-0 min-w-[7rem]">
          <h2 id="health-report-title" ref={headingRef} tabIndex={-1} className="m-0 text-base font-semibold outline-none">
            {checksScreen ? "Choose checks" : "Health report"}
          </h2>
          <div className="text-xs mt-0.5" style={{ color: "var(--text-tertiary)" }}>
            {checksScreen
              ? selectedText
              : `${scope === "PR" ? "This pull request" : scope === "DRAFT" ? "My draft" : scope === "EDITS" ? "Current edits" : scope === "SAVED_EDIT_RULES" ? "Saved file, with your current rules" : "Saved version"}${checkedAgo ? ` · ${checkedAgo}` : ""}`}
          </div>
        </div>
        {!full && <button
          type="button"
          onClick={onClose}
          aria-label="Close Health report"
          className="health-report-action flex items-center justify-center rounded-md min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px]"
          style={{ color: "var(--text-secondary)" }}
        >
          <X size={18} aria-hidden="true" />
        </button>}
      </div>
      {draftMode && scope !== "PR" && !checksScreen && (
        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Which version to check">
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
    </header>
  );
}
