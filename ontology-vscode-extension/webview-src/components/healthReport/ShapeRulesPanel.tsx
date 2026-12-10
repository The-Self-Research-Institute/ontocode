import React, { useId, useState } from "react";
import { useShapeSummary } from "../../hooks/useShapeSummary";
import type { ShapeRuleSummary } from "../../services/healthShapesService";
import { shapeSummaryNote } from "../../utils/healthReportLabels";
import { groupBySubject, RuleGroups } from "./HealthShapeSummaryList";
import { SEVERITY_STYLE } from "./ShapeRuleCard";
import ShapeWarnings from "./ShapeWarnings";

type Filter = "all" | ShapeRuleSummary["severity"];

const shortSubject = (subject: string) => subject.replace(/^Every /, "").replace(/ \(including its subclasses\)$/, "");
const chipClass = "rounded-full px-2.5 py-0.5 text-xs font-semibold";
const segStyle = (on: boolean): React.CSSProperties => ({
  borderColor: on ? "var(--accent)" : "var(--border)",
  color: on ? "var(--accent)" : "var(--text-primary)",
  background: "var(--surface-1)",
});

export default function ShapeRulesPanel({ projectId, text }: { projectId: string; text: string | null }) {
  const state = useShapeSummary(projectId, text);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [openAll, setOpenAll] = useState(true);
  const prefix = useId();

  if (state.kind === "idle") {
    return <p className="m-0">No shape rules yet.</p>;
  }
  if (state.kind === "loading") {
    return <p className="m-0">Reading the rules…</p>;
  }
  if (state.kind === "error") {
    return <p className="m-0">{shapeSummaryNote(null)}</p>;
  }
  const { summary } = state;
  if (summary.status === "DISABLED" || summary.status === "EMPTY") {
    return <p className="m-0">No shape rules yet.</p>;
  }
  if (summary.status === "FAILED") {
    return <p className="m-0">{shapeSummaryNote(summary.reason)}</p>;
  }

  const rules = summary.rules;
  const count = (severity: ShapeRuleSummary["severity"]) => rules.filter((rule) => rule.severity === severity).length;
  const untranslated = rules.filter((rule) => rule.unsummarized.length > 0).length;
  const groups = groupBySubject(rules);
  const needle = query.trim().toLowerCase();
  const visible = (rule: ShapeRuleSummary) =>
    (filter === "all" || rule.severity === filter) &&
    (!needle || [rule.appliesTo, rule.path, rule.message, ...rule.sentences].join(" ").toLowerCase().includes(needle));
  const jump = (index: number) => {
    const target = document.getElementById(`${prefix}-${index}`) as HTMLDetailsElement | null;
    if (target) {
      target.open = true;
      target.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <ShapeWarnings warnings={summary.warnings} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={chipClass} style={{ background: "var(--surface-2, var(--surface-1))", border: "1px solid var(--border)" }}>{rules.length} {rules.length === 1 ? "rule" : "rules"}</span>
        {count("error") > 0 && <span className={chipClass} style={SEVERITY_STYLE.error}>{count("error")} {count("error") === 1 ? "error" : "errors"}</span>}
        {count("warning") > 0 && <span className={chipClass} style={SEVERITY_STYLE.warning}>{count("warning")} {count("warning") === 1 ? "warning" : "warnings"}</span>}
        {count("info") > 0 && <span className={chipClass} style={SEVERITY_STYLE.info}>{count("info")} info</span>}
        <span className={chipClass} style={untranslated === 0 ? { background: "var(--hr-ok-bg)", color: "var(--hr-ok-text)" } : SEVERITY_STYLE.warning}>
          {untranslated === 0 ? "All rules understood" : `${untranslated} not fully translated`}
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[210px_minmax(0,1fr)] md:gap-4">
        <select
          aria-label="Jump to a group"
          defaultValue=""
          onChange={(event) => { if (event.target.value !== "") { jump(Number(event.target.value)); event.target.value = ""; } }}
          className="min-h-[40px] w-full min-w-0 rounded-md border px-2 py-1 text-[13px] md:hidden"
          style={{ borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
        >
          <option value="">Jump to a group…</option>
          {groups.map((group, index) => (
            <option key={group.subject} value={index}>{shortSubject(group.subject)} ({group.items.length})</option>
          ))}
        </select>
        <nav aria-label="Rule groups" className="hidden min-w-0 max-w-full flex-col gap-1.5 md:flex">
          <div className="hidden px-1 text-[11px] font-semibold uppercase tracking-wide md:block" style={{ color: "var(--text-tertiary)" }}>Applies to</div>
          {groups.map((group, index) => (
            <button
              key={group.subject}
              type="button"
              onClick={() => jump(index)}
              className="flex shrink-0 items-center justify-between gap-2 rounded-md border border-transparent px-2.5 py-1.5 text-left text-[13px]"
              style={{ borderColor: "var(--border)", color: "var(--text-primary)", background: "var(--surface-1)" }}
            >
              <span className="min-w-0 truncate">{shortSubject(group.subject)}</span>
              <span style={{ color: "var(--text-tertiary)" }}>{group.items.length}</span>
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search rules, for example unit"
              aria-label="Search rules"
              className="order-first min-h-[40px] w-full min-w-0 rounded-md border px-2 py-1 text-[13px] sm:order-none sm:min-h-0 sm:w-auto sm:min-w-[10rem] sm:flex-1"
              style={{ borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--text-primary)" }}
            />
            <div role="group" aria-label="Filter rules by severity" className="flex gap-1">
              {(["all", "error", "warning"] as Filter[]).map((value) => (
                <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
                  className="min-h-[40px] rounded-md border px-3 py-1 text-[13px] sm:min-h-0" style={segStyle(filter === value)}>
                  {value === "all" ? "All" : value === "error" ? "Errors" : "Warnings"}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setOpenAll((value) => !value)}
              className="min-h-[40px] rounded-md border px-3 py-1 text-[13px] sm:min-h-0" style={segStyle(false)}>
              {openAll ? "Collapse all" : "Expand all"}
            </button>
          </div>
          <RuleGroups rules={rules} idPrefix={prefix} openAll={openAll} visible={visible} />
        </div>
      </div>
    </div>
  );
}
