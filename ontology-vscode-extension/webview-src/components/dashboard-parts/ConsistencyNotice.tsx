import React from "react";
import { notificationService } from "../../services/notificationService";

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function saysInconsistent(result: any): boolean {
  return result?.consistent === false || result?.isConsistent === false;
}

export function unfinishedCheck(result: any): string | null {
  if (result?.success !== false || saysInconsistent(result)) return null;
  const reason = text(result.error) ?? "The consistency check didn't finish.";
  const suggestion = text(result.suggestion);
  return suggestion ? `${reason} ${suggestion}` : reason;
}

export function announceConsistency(result: any, reasoner: string): void {
  if (saysInconsistent(result)) {
    notificationService.error("Ontology Inconsistent", "Open the explanation to inspect the causes.");
    return;
  }
  const note = text(result?.downgradedWarning);
  if (note) {
    notificationService.warning("Consistent, but not everything was checked", note);
    return;
  }
  notificationService.success("Consistency Checked", `${reasoner} reports the ontology is consistent`);
}

export const ReasonerResultNote: React.FC<{ results: any; consistency: any }> = ({ results, consistency }) => {
  const failure = text(consistency?.error);
  const notes = [
    failure && `Consistency not checked: ${failure}`,
    text(results?.downgradedWarning) ?? text(consistency?.downgradedWarning),
  ].filter(Boolean);
  if (notes.length === 0) return null;
  return (
    <div role="status" className="shrink-0 border-b border-yellow-200 bg-yellow-50 px-3 py-2 text-xs text-yellow-800">
      {notes.map((note) => (
        <p key={String(note)} className="wrap-break-word">{note}</p>
      ))}
    </div>
  );
};
