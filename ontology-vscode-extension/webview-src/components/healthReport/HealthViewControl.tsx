import React from "react";

interface HealthViewControlProps {
  grouped: boolean;
  onChange: (grouped: boolean) => void;
}

const OPTIONS: Array<[boolean, string]> = [[true, "By item"], [false, "One per finding"]];

export default function HealthViewControl({ grouped, onChange }: HealthViewControlProps) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 self-start">
      <span className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-tertiary)" }}>View</span>
      <div role="group" aria-label="View" className="inline-flex overflow-hidden rounded-md border" style={{ borderColor: "var(--border)" }}>
        {OPTIONS.map(([value, label], index) => (
          <button
            key={label}
            type="button"
            aria-pressed={grouped === value}
            onClick={() => onChange(value)}
            className="px-3 py-1 text-[13px] min-h-[44px] sm:min-h-0"
            style={{
              borderLeft: index === 0 ? undefined : "1px solid var(--border)",
              background: grouped === value ? "var(--accent-tint)" : "transparent",
              color: grouped === value ? "var(--hr-link)" : "var(--text-secondary)",
              fontWeight: grouped === value ? 600 : 400,
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
