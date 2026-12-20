import React from "react";
import type { ShapeRuleSummary } from "../../services/healthShapesService";
import { useShapeSummary } from "../../hooks/useShapeSummary";
import { shapeSummaryNote } from "../../utils/healthReportLabels";
import ShapeRuleCard, { type NumberedRule } from "./ShapeRuleCard";
import ShapeWarnings from "./ShapeWarnings";

interface HealthShapeSummaryListProps {
  projectId: string;
  text: string | null;
}

export function groupBySubject(rules: ShapeRuleSummary[]): Array<{ subject: string; items: NumberedRule[] }> {
  const groups = new Map<string, NumberedRule[]>();
  rules.forEach((rule, index) => {
    const subject = rule.appliesTo || rule.shape || "Unnamed shape";
    const items = groups.get(subject) ?? [];
    items.push({ rule, number: index + 1 });
    groups.set(subject, items);
  });
  return Array.from(groups, ([subject, items]) => ({ subject, items }));
}

export function RuleGroups({ rules, idPrefix, openAll = true, visible }: {
  rules: ShapeRuleSummary[];
  idPrefix: string;
  openAll?: boolean;
  visible?: (rule: ShapeRuleSummary) => boolean;
}) {
  const groups = groupBySubject(rules)
    .map((group, index) => ({ ...group, index, items: visible ? group.items.filter((item) => visible(item.rule)) : group.items }))
    .filter((group) => group.items.length > 0);
  if (groups.length === 0) {
    return <p className="m-0 text-xs" style={{ color: "var(--text-tertiary)" }}>No rules match.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group) => (
        <details key={`${group.subject}-${openAll}`} id={`${idPrefix}-${group.index}`} open={openAll}>
          <summary className="cursor-pointer wrap-break-word py-1 text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
            {group.subject} &middot; {group.items.length} {group.items.length === 1 ? "rule" : "rules"}
          </summary>
          <ul className="m-0 mt-1 flex list-none flex-col gap-2 p-0">
            {group.items.map((item) => (
              <ShapeRuleCard key={item.number} {...item} />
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
    <div className="flex flex-col gap-2">
      <ShapeWarnings warnings={summary.warnings} />
      <details open aria-label="What these rules say" className="flex flex-col gap-1">
        <summary className="cursor-pointer text-[13px] font-semibold" style={{ color: "var(--text-primary)" }}>
          What these rules say &middot; {summary.rules.length} {summary.rules.length === 1 ? "rule" : "rules"}
        </summary>
        <div className="mt-1"><RuleGroups rules={summary.rules} idPrefix="live-rules" /></div>
      </details>
    </div>
  );
}
