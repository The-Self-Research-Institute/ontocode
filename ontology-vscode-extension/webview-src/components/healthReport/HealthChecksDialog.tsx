import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import HealthCheckRows, { type HealthCheckRowsProps } from "./HealthCheckRows";

interface HealthChecksDialogProps {
  rows: HealthCheckRowsProps;
  selected: string;
  onClose: () => void;
}

export default function HealthChecksDialog({ rows, selected, onClose }: HealthChecksDialogProps) {
  const doneRef = useRef<HTMLButtonElement>(null);
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    doneRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-6"
      style={{ background: "rgba(0,0,0,0.55)" }}
      onMouseDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOnBackdrop.current && event.target === event.currentTarget) {
          onClose();
        }
        pressedOnBackdrop.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose checks"
        className="health-report flex max-h-full w-full flex-col border shadow-2xl sm:w-[420px] sm:rounded-xl"
        style={{ background: "var(--surface-1)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
      >
        <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="m-0 text-base font-semibold" style={{ color: "var(--text-primary)" }}>Choose checks</h2>
          <div className="text-xs" style={{ color: "var(--text-tertiary)" }}>{selected}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-[13px]">
          <HealthCheckRows {...rows} />
        </div>
        <div className="border-t px-4 py-3" style={{ borderColor: "var(--border)" }}>
          <button
            ref={doneRef}
            type="button"
            onClick={onClose}
            className="w-full rounded-md border px-3 py-2.5 text-sm font-semibold min-h-[44px]"
            style={{ background: "var(--accent)", borderColor: "var(--accent)", color: "var(--on-accent)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
