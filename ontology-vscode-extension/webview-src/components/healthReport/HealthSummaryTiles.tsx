import React from "react";
import type { HealthReportPage } from "../../services/healthReportTypes";

const SHAPE_CODE = "SHACL_RESULT";

interface Tile {
  label: string;
  value: number;
  color: string;
}

export default function HealthSummaryTiles({ page }: { page: HealthReportPage }) {
  const count = (severity: "ERROR" | "WARNING") => page.totalsBySeverity?.[severity]?.count ?? 0;
  const items = page.groups?.find((group) => group.code === SHAPE_CODE)?.items;
  const tiles: Tile[] = [
    { label: count("ERROR") === 1 ? "error" : "errors", value: count("ERROR"), color: "var(--hr-err-text)" },
    { label: count("WARNING") === 1 ? "warning" : "warnings", value: count("WARNING"), color: "var(--hr-warn-text)" },
  ];
  if (typeof items === "number") {
    tiles.push({ label: items === 1 ? "item affected" : "items affected", value: items, color: "var(--text-primary)" });
  }
  if (tiles.every((tile) => tile.value === 0)) {
    return null;
  }
  return (
    <div role="group" aria-label="Summary" className="grid shrink-0 gap-2" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
      {tiles.map((tile) => (
        <div key={tile.label} className="min-w-0 rounded-lg border px-2 py-1.5 sm:px-3" style={{ borderColor: "var(--border)", background: "var(--surface-1)" }}>
          <div className="text-lg font-bold leading-tight" style={{ color: tile.color }}>{tile.value}</div>
          <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{tile.label}</div>
        </div>
      ))}
    </div>
  );
}
