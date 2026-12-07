import React from "react";

export type ShapeTab = "plain" | "text" | "edit";

interface ShapeRulesTabsProps {
  tab: ShapeTab;
  editable: boolean;
  dirty: boolean;
  onSelect: (tab: ShapeTab) => void;
}

const LABELS: Record<ShapeTab, string> = { plain: "Plain English", text: "Rule text", edit: "Edit" };

export default function ShapeRulesTabs({ tab, editable, dirty, onSelect }: ShapeRulesTabsProps) {
  const tabs: ShapeTab[] = editable ? ["plain", "text", "edit"] : ["plain", "text"];
  return (
    <div role="tablist" aria-label="Shape rules views" className="flex w-full max-w-full gap-0.5 overflow-x-auto sm:w-auto rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }}>
      {tabs.map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          onClick={() => onSelect(value)}
          className="min-h-[40px] flex-1 shrink-0 whitespace-nowrap rounded-md px-2 py-1 sm:px-3 text-[13px] sm:min-h-0"
          style={{
            background: tab === value ? "var(--surface-2, var(--surface-1))" : "transparent",
            color: tab === value ? "var(--text-primary)" : "var(--text-secondary)",
            fontWeight: tab === value ? 600 : 400,
          }}
        >
          {LABELS[value]}
          {value === "edit" && dirty ? " •" : ""}
        </button>
      ))}
    </div>
  );
}
