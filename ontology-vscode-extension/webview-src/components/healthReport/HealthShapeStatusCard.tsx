import React from "react";
import type { ShapeCardState } from "../../utils/healthShapeCard";

interface HealthShapeStatusCardProps {
  title: string;
  state: ShapeCardState;
  editable: boolean;
  onOpen: () => void;
}

interface Look {
  border: string;
  line: string;
  color: string;
  badge: string | null;
  badgeStyle: React.CSSProperties;
}

const NEUTRAL_BADGE: React.CSSProperties = { background: "var(--surface-2, var(--surface-1))", color: "var(--text-secondary)" };

function look(state: ShapeCardState): Look {
  switch (state.kind) {
    case "problems":
      return {
        border: "var(--hr-warn-text)",
        line: `${state.count} ${state.count === 1 ? "problem" : "problems"} found`,
        color: "var(--hr-warn-text)",
        badge: String(state.count),
        badgeStyle: { background: "var(--hr-warn-bg)", color: "var(--hr-warn-text)" },
      };
    case "passing":
      return {
        border: "var(--hr-ok-text)",
        line: "All passing",
        color: "var(--hr-ok-text)",
        badge: "✓",
        badgeStyle: { background: "var(--hr-ok-bg)", color: "var(--hr-ok-text)" },
      };
    case "empty":
      return {
        border: "var(--hr-link)",
        line: "No rules yet. Rules describe what your data must look like.",
        color: "var(--text-tertiary)",
        badge: "0",
        badgeStyle: NEUTRAL_BADGE,
      };
    case "failed":
      return { border: "var(--border)", line: `Couldn't check: ${state.text}`, color: "var(--hr-warn-text)", badge: "!", badgeStyle: NEUTRAL_BADGE };
    case "checking":
      return { border: "var(--border)", line: "Checking the rules…", color: "var(--text-tertiary)", badge: "…", badgeStyle: NEUTRAL_BADGE };
    default:
      return { border: "var(--border)", line: "The checks your data must pass", color: "var(--text-tertiary)", badge: null, badgeStyle: NEUTRAL_BADGE };
  }
}

const SHOWN_NAMES = 3;

export function unmatchedLine(names: string[]): string | null {
  if (names.length === 0) {
    return null;
  }
  const shown = names.slice(0, SHOWN_NAMES).join(", ");
  const more = names.length > SHOWN_NAMES ? ` and ${names.length - SHOWN_NAMES} more` : "";
  const subject = names.length === 1 ? "1 rule matched" : `${names.length} rules matched`;
  return `${subject} no items: ${shown}${more}. Check the class or property names.`;
}

export default function HealthShapeStatusCard({ title, state, editable, onOpen }: HealthShapeStatusCardProps) {
  const view = look(state);
  const unmatched = state.kind === "problems" || state.kind === "passing" ? unmatchedLine(state.unmatched) : null;
  const empty = state.kind === "empty";
  if (empty && !editable) {
    return (
      <div className="flex flex-col gap-1 rounded-md border px-3 py-2.5 text-[13px]" style={{ borderColor: view.border, borderStyle: "dashed" }}>
        <span className="font-medium" style={{ color: "var(--text-primary)" }}>{title}</span>
        <span className="text-xs" style={{ color: view.color }}>No rules yet.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border px-3 py-2.5 text-[13px]"
      style={{ borderColor: view.border, borderWidth: state.kind === "waiting" ? 1 : 1.5, borderStyle: empty ? "dashed" : "solid", color: "var(--text-secondary)" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium" style={{ color: "var(--text-primary)" }}>{title}</span>
        {view.badge && (
          <span className="rounded-full px-2 text-[11.5px] font-bold" style={view.badgeStyle} aria-hidden="true">{view.badge}</span>
        )}
      </div>
      <span className="text-xs" role="status" style={{ color: view.color }}>{view.line}</span>
      {unmatched && <span className="text-xs" style={{ color: "var(--hr-warn-text)" }}>{unmatched}</span>}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="w-full rounded-md border px-2.5 py-1.5 text-[13px] font-medium min-h-[44px] sm:min-h-0"
        style={empty
          ? { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" }
          : { borderColor: "var(--border)", background: "var(--surface-1)", color: "var(--hr-link)" }}
      >
        {empty ? "Add shape rules" : editable ? "View and edit rules" : "View rules"}
      </button>
    </div>
  );
}
