import React, { useState } from "react";
import ShapeRulesDialog from "./ShapeRulesDialog";
import { diffLines } from "../../utils/healthRules";
import type { HealthRules } from "../../hooks/useHealthRules";

interface HealthRulesNoticeProps {
  rules: HealthRules;
  webDraft: boolean;
}

type View = "saved" | "edits" | "changes";

const WORDS = {
  file: { head: "Shape rules changed, not saved to the file", tail: "The saved file keeps the old rules until you use File > Save.", saved: "In the saved file", edits: "In your current edits", title: "Shape rules: saved file and your edits" },
  draft: { head: "Shape rules changed in this draft, not published", tail: "The published version keeps the old rules until you publish your draft.", saved: "In the published version", edits: "In my draft", title: "Shape rules: published version and my draft" },
};

const TINT: Record<string, string> = { add: "rgba(34,197,94,0.18)", rm: "rgba(239,68,68,0.18)", same: "transparent" };
const MARK: Record<string, string> = { add: "+ ", rm: "- ", same: "  " };

export default function HealthRulesNotice({ rules, webDraft }: HealthRulesNoticeProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("saved");
  if (rules.change !== "DIFFER") {
    return null;
  }
  const words = webDraft ? WORDS.draft : WORDS.file;
  const tabs: Array<[View, string]> = [["saved", words.saved], ["edits", words.edits], ["changes", "What changed"]];
  const note = {
    saved: webDraft ? "Read-only. These are the rules everyone else gets." : "Read-only. These are the rules the saved file has.",
    edits: "Read-only. These are the rules your next check uses.",
    changes: "Lines starting with - were removed. Lines starting with + were added.",
  }[view];
  const text = view === "saved" ? rules.saved.text : rules.edits.text;
  return (
    <div className="health-rules-notice mx-3.5 mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md px-3 py-1.5 text-xs" role="note"
      style={{ background: "var(--warning-bg, rgba(245,158,11,0.14))", borderLeft: "3px solid var(--warning, #f59e0b)", color: "var(--text-primary)" }}>
      <strong className="text-[13px]">{words.head}</strong>
      <button type="button" className="underline" style={{ color: "var(--accent, #3b82f6)" }} onClick={() => { setView("saved"); setOpen(true); }}>
        See what changed
      </button>
      {open && (
        <ShapeRulesDialog title={words.title} onClose={() => setOpen(false)}
          tabs={(
            <div role="tablist" aria-label="Rules to show" className="flex w-full gap-0.5 overflow-x-auto rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }}>
              {tabs.map(([value, label]) => (
                <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => setView(value)}
                  className="min-h-[40px] flex-1 shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[13px] sm:min-h-0"
                  style={{ background: view === value ? "var(--surface-2, var(--surface-1))" : "transparent", color: view === value ? "var(--text-primary)" : "var(--text-secondary)", fontWeight: view === value ? 600 : 400 }}>
                  {label}
                </button>
              ))}
            </div>
          )}>
          <div className="flex flex-col gap-2">
            <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{words.tail}</div>
            <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{note}</div>
            {view === "changes" ? (
              <div className="overflow-x-auto rounded-md border py-1 font-mono text-xs" style={{ borderColor: "var(--border)" }} tabIndex={0} aria-label="Changed rule lines">
                {diffLines(rules.saved.text, rules.edits.text).map((line, index) => (
                  <div key={index} className="whitespace-pre px-2" style={{ background: TINT[line.kind] }}>{MARK[line.kind] + line.text}</div>
                ))}
              </div>
            ) : (
              <pre className="m-0 overflow-x-auto whitespace-pre rounded-md border p-2 font-mono text-xs" style={{ borderColor: "var(--border)" }} tabIndex={0}>
                {text ?? "No shape rules."}
              </pre>
            )}
            <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>To edit the rules, use the Shape rules box. This view never changes your file.</div>
          </div>
        </ShapeRulesDialog>
      )}
    </div>
  );
}
