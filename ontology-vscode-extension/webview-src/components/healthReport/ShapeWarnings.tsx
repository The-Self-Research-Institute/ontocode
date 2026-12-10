import React from "react";

export default function ShapeWarnings({ warnings }: { warnings?: string[] }) {
  if (!warnings || warnings.length === 0) {
    return null;
  }
  return (
    <section aria-label="Check these" className="flex flex-col gap-1 rounded-md px-3 py-2 text-[13px]"
      style={{ background: "var(--hr-warn-bg)", color: "var(--text-primary)" }}>
      <h4 className="m-0 text-[13px] font-semibold" style={{ color: "var(--hr-warn-text)" }}>
        Check {warnings.length === 1 ? "this" : "these"}
      </h4>
      <ul className="m-0 list-disc pl-4">
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </section>
  );
}
