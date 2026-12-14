import React, { useRef } from "react";
import { HEALTH_DOCK, useHealthDockHeight } from "../../hooks/useHealthDockHeight";

interface HealthControlsDockProps {
  children: React.ReactNode;
}

export default function HealthControlsDock({ children }: HealthControlsDockProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const dock = useHealthDockHeight(bodyRef);
  return (
    <div className="health-controls-dock shrink-0 flex flex-col border-t" style={{ borderColor: "var(--border)" }}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the version and rules area"
        aria-valuemin={HEALTH_DOCK.min}
        aria-valuemax={Math.max(HEALTH_DOCK.min, dock.natural)}
        aria-valuenow={Math.max(HEALTH_DOCK.min, dock.shown)}
        tabIndex={0}
        title="Drag up or down to show more of the findings. Double-click to reset."
        className="health-dock-grip"
        {...dock.handle}
      />
      <div ref={bodyRef} className="health-dock-body overflow-y-auto" style={{ maxHeight: dock.height ?? undefined }}>
        {children}
      </div>
    </div>
  );
}
