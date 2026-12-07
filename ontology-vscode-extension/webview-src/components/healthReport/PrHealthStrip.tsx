import React, { useEffect } from "react";
import { Activity } from "lucide-react";
import { usePrHealthReport } from "../../hooks/usePrHealthReport";
import { comparisonSummary, type HealthComparison } from "../../utils/healthReportCompare";
import { isClean, isRunning, totalFound, type HealthView } from "../../utils/healthReportState";
import { openPrHealth, setPrNewProblems, usePrNewProblems, type PrNewProblems } from "../../utils/prHealthBridge";

export { prHealthVersion } from "../../utils/prHealthBridge";

type StripAction = "check" | "details";
type StripTone = "neutral" | "busy" | "ok" | "problem";

export interface StripState {
  text: string;
  tone: StripTone;
  button?: { label: string; action: StripAction };
}

const TONE_COLORS: Record<StripTone, string> = {
  neutral: "var(--text-disabled)",
  busy: "var(--accent)",
  ok: "var(--success)",
  problem: "var(--warning)",
};

const CHECKING: StripState = { text: "Checking this pull request…", tone: "busy" };
const DETAILS = { label: "View details", action: "details" as const };

function reportState(view: Extract<HealthView, { kind: "report" }>, comparison: HealthComparison | null): StripState {
  if (view.stale) {
    return { text: "This check is out of date. The pull request has changed.", tone: "neutral", button: { label: "Check again", action: "check" } };
  }
  if (isRunning(view.report)) {
    return CHECKING;
  }
  if (isClean(view.report)) {
    return { text: "No problems found in this pull request", tone: "ok", button: DETAILS };
  }
  if (comparison) {
    return { text: comparisonSummary(comparison), tone: "problem", button: DETAILS };
  }
  const total = totalFound(view.report);
  const words = `${total} ${total === 1 ? "problem" : "problems"}${view.report.status === "INCOMPLETE" ? " (partial)" : ""}`;
  return { text: view.report.comparisonBaselineReportId ? words : `${words} · comparison not available`, tone: "problem", button: DETAILS };
}

export function stripState(view: HealthView, comparison: HealthComparison | null): StripState | null {
  switch (view.kind) {
    case "noAccess":
      return null;
    case "idle":
      return { text: "Looking for the last check…", tone: "neutral" };
    case "notChecked":
    case "expired":
      return { text: "Not checked yet", tone: "neutral", button: { label: "Check this PR", action: "check" } };
    case "starting":
      return CHECKING;
    case "waiting":
    case "busy":
      return view.retryAt !== null
        ? CHECKING
        : { text: "The checker is busy. Try again in a moment.", tone: "neutral", button: { label: "Try again", action: "check" } };
    case "unavailable":
      return { text: "This pull request's snapshot is no longer available", tone: "neutral" };
    case "error":
      return { text: "Couldn't check this pull request", tone: "neutral", button: { label: "Try again", action: "check" } };
    case "report":
      return reportState(view, comparison);
    default:
      return null;
  }
}

export function newProblemsText({ total, errors }: PrNewProblems): string {
  const problems = `${total} new ${total === 1 ? "problem" : "problems"}`;
  const errorPart = errors > 0 ? ` (${errors} ${errors === 1 ? "error" : "errors"})` : "";
  return `This pull request adds ${problems}${errorPart}. You can still approve.`;
}

export function PrHealthWarning({ prId }: { prId: string }) {
  const problems = usePrNewProblems(prId);
  if (problems.total <= 0) {
    return null;
  }
  return (
    <div className="mt-3 flex items-center gap-1.5 text-xs">
      <span aria-hidden="true" className="inline-block w-2 h-2 rounded-full" style={{ background: "var(--warning)" }} />
      <span>{newProblemsText(problems)}</span>
    </div>
  );
}

export default function PrHealthStrip({ projectId, prId, version = "" }: { projectId: string; prId: string; version?: string }) {
  const { view, machine, comparison, newProblems } = usePrHealthReport(projectId, prId, true, version);
  const state = stripState(view, comparison);

  useEffect(() => {
    openPrHealth({ projectId, prId, version, open: false });
  }, [projectId, prId, version]);

  useEffect(() => {
    setPrNewProblems(prId, newProblems);
  }, [prId, newProblems]);

  useEffect(() => () => setPrNewProblems(prId, null), [prId]);

  if (!state) {
    return null;
  }
  const { button } = state;
  return (
    <div className="mt-2 flex items-center gap-2 rounded border px-2 py-1.5 text-xs" style={{ borderColor: "var(--color-border)" }}>
      <Activity size={12} aria-hidden="true" className="flex-shrink-0" />
      <span aria-hidden="true" className="inline-block w-2 h-2 flex-shrink-0 rounded-full" style={{ background: TONE_COLORS[state.tone] }} />
      <span role="status" className="flex-1 min-w-0">Health · {state.text}</span>
      {button && (
        <button
          type="button"
          onClick={() => (button.action === "check" ? machine.start(true) : openPrHealth({ projectId, prId, version, open: true }))}
          className="flex-shrink-0 font-medium hover:underline"
          style={{ color: "var(--hr-link, var(--accent))" }}
        >
          {button.label}
        </button>
      )}
    </div>
  );
}
