import React from "react";
import HealthCheckRows, { type HealthCheckRowsProps } from "./HealthCheckRows";

export default function HealthChecksScreen(props: HealthCheckRowsProps) {
  return (
    <section aria-label="Choose checks" className="flex flex-col gap-1 text-[13px]" style={{ color: "var(--text-secondary)" }}>
      <HealthCheckRows {...props} />
    </section>
  );
}
