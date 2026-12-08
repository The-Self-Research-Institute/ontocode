import React from "react";
import type { ShapeRuleSummary } from "../../services/healthShapesService";

export const SEVERITY_WORD: Record<ShapeRuleSummary["severity"], string> = { error: "Error", warning: "Warning", info: "Info" };
export const SEVERITY_STYLE: Record<ShapeRuleSummary["severity"], React.CSSProperties> = {
  error: { background: "var(--hr-err-bg)", color: "var(--hr-err-text)" },
  warning: { background: "var(--hr-warn-bg)", color: "var(--hr-warn-text)" },
  info: { background: "var(--hr-info-bg)", color: "var(--hr-info-text)" },
};

const DECIDING_WORDS = /(exactly one|at least one|at most \d+|between \d+ and \d+|one of|\bnot\b)/;

function Emphasised({ text }: { text: string }) {
  return (
    <>
      {text.split(DECIDING_WORDS).map((part, index) =>
        index % 2 === 1 ? <strong key={index} style={{ color: "var(--text-primary)" }}>{part}</strong> : <React.Fragment key={index}>{part}</React.Fragment>,
      )}
    </>
  );
}

export interface NumberedRule {
  rule: ShapeRuleSummary;
  number: number;
}

export default function ShapeRuleCard({ rule, number }: NumberedRule) {
  return (
    <li
      className="grid grid-cols-[28px_minmax(0,1fr)] gap-2.5 rounded-lg border px-3 py-2.5"
      style={{ opacity: rule.deactivated ? 0.6 : 1, borderColor: "var(--border)", background: "var(--surface-2, var(--surface-1))" }}
    >
      <span
        aria-label={`Rule ${number}`}
        className="flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold"
        style={SEVERITY_STYLE[rule.severity]}
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
          <span className="rounded-full px-2 py-px text-[11px] font-bold" style={SEVERITY_STYLE[rule.severity]}>{SEVERITY_WORD[rule.severity]}</span>
          {rule.path && <span>{rule.path}</span>}
          {rule.deactivated && <span>Switched off</span>}
        </div>
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4">
          {rule.sentences.map((sentence) => (
            <li key={sentence} style={{ textDecoration: rule.deactivated ? "line-through" : "none", overflowWrap: "anywhere" }}>
              <Emphasised text={sentence} />
            </li>
          ))}
        </ul>
        {rule.unsummarized.length > 0 && (
          <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>
            Other rule: {rule.unsummarized.join(", ")}. See the rule text.
          </div>
        )}
        {rule.message && (
          <div className="border-t border-dashed pt-1 text-xs" style={{ color: "var(--text-tertiary)", borderColor: "var(--border)", overflowWrap: "anywhere" }}>
            <span className="font-semibold">Message shown:</span> {rule.message}
          </div>
        )}
      </div>
    </li>
  );
}
