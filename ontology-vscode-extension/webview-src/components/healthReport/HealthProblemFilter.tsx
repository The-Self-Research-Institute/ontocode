import React, { useEffect, useRef, useState } from "react";

export interface ProblemRow {
  code: string | null;
  name: string;
  count: string;
  share: number | null;
}

interface HealthProblemFilterProps {
  rows: ProblemRow[];
  pressed: string | null;
  onCode: (code: string | null) => void;
}

export default function HealthProblemFilter({ rows, pressed, onCode }: HealthProblemFilterProps) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLButtonElement>(null);
  const current = rows.find((row) => row.code === pressed) ?? rows[0];

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        header.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  return (
    <div role="group" aria-label="Filter by problem" className="health-problem-filter shrink-0 overflow-hidden rounded-md border" style={{ borderColor: "var(--border)" }}>
      <button
        ref={header}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left min-h-[44px] sm:min-h-0"
        style={{ background: "var(--surface-1)", color: "var(--text-primary)" }}
      >
        <span className="flex-1 min-w-0">
          <span className="block text-[11px] uppercase tracking-wide" style={{ color: "var(--text-tertiary)" }}>Problem type</span>
          <strong className="block truncate text-[13px]">{current.name}</strong>
        </span>
        <span className="text-[13px] tabular-nums" style={{ color: "var(--text-secondary)" }}>{current.count}</span>
        <span aria-hidden="true" style={{ color: "var(--hr-link)" }}>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="border-t" style={{ borderColor: "var(--border)" }}>
          {rows.map((row) => {
            const on = row.code === pressed;
            return (
              <button
                key={row.code ?? "ALL"}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  onCode(row.code);
                  setOpen(false);
                  header.current?.focus();
                }}
                className="grid w-full grid-cols-[1fr_auto] gap-x-2.5 gap-y-1 border-b px-2.5 py-2 text-left text-[13px] last:border-b-0 min-h-[44px] sm:min-h-0"
                style={{ borderColor: "var(--border)", background: on ? "var(--accent-tint)" : "transparent", color: on ? "var(--hr-link)" : "var(--text-primary)", fontWeight: on ? 600 : 400 }}
              >
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="tabular-nums" style={{ color: "var(--text-secondary)", fontWeight: 400 }}>{row.count}</span>
                {row.share !== null && (
                  <span aria-hidden="true" className="col-span-2 h-1 rounded-sm" style={{ background: "var(--surface-2, var(--border))" }}>
                    <span className="block h-full rounded-sm" style={{ width: `${row.share}%`, background: on ? "var(--accent)" : "var(--text-tertiary)", opacity: on ? 1 : 0.5 }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
