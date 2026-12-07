import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

interface ShapeRulesDialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export default function ShapeRulesDialog({ title, onClose, children }: ShapeRulesDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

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
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6"
      style={{ background: "rgba(0,0,0,0.55)" }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-[min(1080px,100%)] flex-col rounded-xl border shadow-2xl"
        style={{ background: "var(--surface-1)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
      >
        <div className="flex items-center gap-3 border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
          <h2 className="m-0 text-base font-semibold" style={{ color: "var(--text-primary)" }}>{title}</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close shape rules"
            onClick={onClose}
            className="ml-auto rounded-md border px-3 py-1.5 text-[13px] font-medium"
            style={{ borderColor: "var(--border)", color: "var(--text-primary)" }}
          >
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-[13px]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
