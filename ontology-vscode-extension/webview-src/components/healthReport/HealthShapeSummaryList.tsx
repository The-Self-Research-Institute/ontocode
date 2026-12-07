import React from "react";
import type { ShapeRuleSummary } from "../../services/healthShapesService";
import { useShapeSummary } from "../../hooks/useShapeSummary";
import { shapeSummaryNote } from "../../utils/healthReportLabels";

interface HealthShapeSummaryListProps {
  projectId: string;
  text: string | null;
}

const SEVERITY_WORD: Record<ShapeRuleSummary["severity"], string> = { error: "Error", warning: "Warning", info: "Info" };
const SEVERITY_STYLE: Record<ShapeRuleSummary["severity"], React.CSSProperties> = {
  error: { background: "var(--hr-err-bg)", color: "var(--hr-err-text)" },
  warning: { background: "var(--hr-warn-bg)", color: "var(--hr-warn-text)" },
  info: { background: "var(--hr-info-bg)", color: "var(--hr-info-text)" },
};

interface NumberedRule {
  rule: ShapeRuleSummary;
  number: number;
}

function groupBySubject(rules: ShapeRuleSummary[]): Array<{ subject: string; items: NumberedRule[] }> {
  const groups = new Map<string, NumberedRule[]>();
  rules.forEach((rule, index) => {
    const subject = rule.appliesTo || rule.shape;
    const items = groups.get(subject) ?? [];
    items.push({ rule, number: index + 1 });
    groups.set(subject, items);
  });
  return Array.from(groups, ([subject, items]) => ({ subject, items }));
}

function RuleItem({ rule, number }: NumberedRule) {
  return (
    <li className="flex gap-2 py-2" style={{ opacity: rule.deactivated ? 0.6 : 1, borderTop: "1px solid var(--border-subtle, rgba(128,128,128,0.25))" }}>
      <span className="w-6 shrink-0 text-right text-xs" style={{ color: "var(--text-tertiary)" }}>{number}.</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs" style={{ color: "var(--text-tertiary)" }}>
          <span className="rounded px-1.5 py-px text-[11px] font-medium" style={SEVERITY_STYLE[rule.severity]}>{SEVERITY_WORD[rule.severity]}</span>
          {rule.path && <span>{rule.path}</span>}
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
      </div>
    </li>
  );
}

function RuleGroups({ rules }: { rules: ShapeRuleSummary[] }) {
  return (
    <div className="flex flex-col gap-2">
      {groupBySubject(rules).map((group) => (
        <details key={group.subject} open>
          <summary className="cursor-pointer text-[13px] font-medium" style={{ color: "var(--text-primary)" }}>
            {group.subject} &middot; {group.items.length} {group.items.length === 1 ? "rule" : "rules"}
          </summary>
          <ul className="m-0 mt-1 flex list-none flex-col p-0">
            {group.items.map((item) => (
              <RuleItem key={item.number} {...item} />
            ))}
          </ul>
        </details>
      ))}
    </div>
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
  if (summary.status === "FAILED") {
    return <section aria-label="What these rules say" className="flex flex-col gap-1">{heading}<p className="m-0 text-xs">{shapeSummaryNote(summary.reason)}</p></section>;
  }
  return (
    <details open aria-label="What these rules say" className="flex flex-col gap-1">
      <summary className="cursor-pointer text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
        What these rules say &middot; {summary.rules.length} {summary.rules.length === 1 ? "rule" : "rules"}
      </summary>
      <div className="mt-1"><RuleGroups rules={summary.rules} /></div>
    </details>
  );
}
