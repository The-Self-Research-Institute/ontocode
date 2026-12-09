import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

interface ShapeRulesDialogProps {
  title: string;
  tabs?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

export default function ShapeRulesDialog({ title, tabs, onClose, children }: ShapeRulesDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const pressedOnBackdrop = useRef(false);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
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
      className="fixed inset-0 z-[70] flex items-stretch justify-center p-0 sm:items-center sm:p-6"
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
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="health-report flex h-full w-full min-w-0 flex-col border shadow-2xl sm:h-[min(760px,92vh)] sm:w-[min(1080px,100%)] sm:rounded-xl"
        style={{ background: "var(--surface-1)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2.5 sm:px-5 sm:py-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="m-0 text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h2>
          <div className="order-last w-full min-w-0 sm:order-none sm:w-auto">{tabs}</div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close shape rules"
            onClick={onClose}
            className="ml-auto min-h-[36px] rounded-md border px-3 py-1.5 text-[13px] font-medium sm:min-h-0"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            Close
          </button>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-3 text-[13px] sm:px-5 sm:py-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
