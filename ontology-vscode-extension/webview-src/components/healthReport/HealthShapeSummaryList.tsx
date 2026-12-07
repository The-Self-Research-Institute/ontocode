import React from "react";
import type { ShapeRuleSummary } from "../../services/healthShapesService";
import { useShapeSummary } from "../../hooks/useShapeSummary";
import { shapeSummaryNote } from "../../utils/healthReportLabels";

interface HealthShapeSummaryListProps {
  projectId: string;
  text: string | null;
}

const SEVERITY_WORD: Record<ShapeRuleSummary["severity"], string> = { error: "Error", warning: "Warning", info: "Info" };

function RuleItem({ rule }: { rule: ShapeRuleSummary }) {
  const subject = [rule.appliesTo, rule.path].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-0.5" style={{ opacity: rule.deactivated ? 0.6 : 1 }}>
      <div className="flex flex-wrap items-center gap-x-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
        <span>{subject || rule.shape}</span>
        <span>{SEVERITY_WORD[rule.severity]}</span>
        {rule.deactivated && <span>Switched off</span>}
      </div>
      {rule.sentences.map((sentence) => (
        <div key={sentence} style={{ textDecoration: rule.deactivated ? "line-through" : "none" }}>{sentence}</div>
      ))}
      {rule.unsummarized.length > 0 && (
        <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          Other rule: {rule.unsummarized.join(", ")}. See the rule text below.
        </div>
      )}
      {rule.message && <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>Message: {rule.message}</div>}
    </li>
  );
}

export default function HealthShapeSummaryList({ projectId, text }: HealthShapeSummaryListProps) {
  const state = useShapeSummary(projectId, text);
  if (state.kind === "idle") {
    return null;
  }
  const heading = <h4 className="m-0 text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>What these rules say</h4>;
  if (state.kind === "loading") {
    return <section aria-label="What these rules say" className="flex flex-col gap-1">{heading}<p className="m-0 text-xs">Reading the rules…</p></section>;
  }
  if (state.kind === "error") {
    return <section aria-label="What these rules say" className="flex flex-col gap-1">{heading}<p className="m-0 text-xs">{shapeSummaryNote(null)}</p></section>;
  }
  const { summary } = state;
  if (summary.status === "DISABLED" || summary.status === "EMPTY") {
    return null;
  }
  return (
    <section aria-label="What these rules say" className="flex flex-col gap-1">
      {heading}
      {summary.status === "FAILED" ? (
        <p className="m-0 text-xs">{shapeSummaryNote(summary.reason)}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {summary.rules.map((rule, index) => (
            <RuleItem key={`${rule.shape}-${rule.path ?? ""}-${index}`} rule={rule} />
          ))}
        </ul>
      )}
    </section>
  );
}
