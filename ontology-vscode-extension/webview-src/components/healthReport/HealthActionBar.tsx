import React from "react";
import { isRunning, type HealthView } from "../../utils/healthReportState";

interface HealthActionBarProps {
  view: HealthView;
  canCheck: boolean;
  checksScreen: boolean;
  onCheck: () => void;
  onStop: () => void;
  onDone: () => void;
  checkLabel?: string;
}

export interface CheckAction {
  label: string;
  primary: boolean;
  busy?: boolean;
}

export function checkAction(view: HealthView): CheckAction | null {
  switch (view.kind) {
    case "notChecked":
      return { label: "Check now", primary: true };
    case "error":
    case "expired":
      return { label: "Check again", primary: true };
    case "waiting":
    case "busy":
      return view.retryAt === null ? { label: "Check again", primary: true } : { label: "Checking…", primary: false, busy: true };
    case "report":
      if (isRunning(view.report) && !view.stale) {
        return null;
      }
      return { label: "Check again", primary: view.stale };
    case "starting":
      return { label: "Checking…", primary: false, busy: true };
    default:
      return null;
  }
}

const PRIMARY: React.CSSProperties = { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" };
const SECONDARY: React.CSSProperties = { background: "var(--surface-1)", borderColor: "var(--border)", color: "var(--hr-link)" };

export default function HealthActionBar({ view, canCheck, checksScreen, onCheck, onStop, onDone, checkLabel }: HealthActionBarProps) {
  const stoppable = view.kind === "report" && isRunning(view.report) && !view.stale;
  const action = checkAction(view);
  if (!checksScreen && !stoppable && !action) {
    return null;
  }
  const label = checksScreen ? "Done" : stoppable ? "Stop" : !canCheck ? "Pick at least one check" : checkLabel && !action!.busy ? checkLabel : action!.label;
  const primary = checksScreen || (!stoppable && canCheck && !!action?.primary);
  const disabled = !checksScreen && !stoppable && (!canCheck || !!action?.busy);
  const onClick = checksScreen ? onDone : stoppable ? onStop : onCheck;
  return (
    <div className="health-report-bar shrink-0 border-t px-3.5 py-2.5" style={{ borderColor: "var(--border)" }}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={stoppable ? "Stops after the check that is running now. Finished checks keep their results." : undefined}
        className="health-report-action w-full rounded-md border px-3 py-2.5 text-sm font-semibold min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
        style={primary ? PRIMARY : SECONDARY}
      >
        {label}
      </button>
    </div>
  );
}
