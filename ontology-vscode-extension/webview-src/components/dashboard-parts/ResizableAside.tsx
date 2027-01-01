import { localStorage } from "../../utils/appStorage";
import React, { useEffect, useRef, useState } from "react";

type ResizableAsideProps = {
  storageKey: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
  side?: "left" | "right";
  stackBelow?: number;
  className?: string;
  children: React.ReactNode;
};

const KEY_STEP = 16;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readStoredWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const stored = Number(localStorage.getItem(key));
    return Number.isFinite(stored) && stored > 0 ? clamp(stored, min, max) : fallback;
  } catch {
    return fallback;
  }
}

function storeWidth(key: string, width: number) {
  try {
    localStorage.setItem(key, String(width));
  } catch {
    return;
  }
}

export function useStacked(stackBelow: number | undefined): boolean {
  const query = stackBelow ? `(max-width: ${stackBelow - 1}px)` : null;
  const [stacked, setStacked] = useState(() => (query && typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (!query || typeof window.matchMedia !== "function") {return;}
    const media = window.matchMedia(query);
    const update = () => setStacked(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return stacked;
}

export function ResizableAside({
  storageKey,
  defaultWidth,
  minWidth = 180,
  maxWidth = 640,
  side = "left",
  stackBelow,
  className = "",
  children,
}: ResizableAsideProps) {
  const key = `ontocode.panelWidth.${storageKey}`;
  const [width, setWidth] = useState(() => readStoredWidth(key, defaultWidth, minWidth, maxWidth));
  const [active, setActive] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const stacked = useStacked(stackBelow);

  const commit = (next: number) => {
    const clamped = clamp(Math.round(next), minWidth, maxWidth);
    setWidth(clamped);
    storeWidth(key, clamped);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    drag.current = { startX: event.clientX, startWidth: width };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) {return;}
    const delta = side === "left" ? event.clientX - start.startX : start.startX - event.clientX;
    setWidth(clamp(start.startWidth + delta, minWidth, maxWidth));
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) {return;}
    drag.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    commit(width);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
    const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
    if (event.key === grow) {commit(width + KEY_STEP);}
    else if (event.key === shrink) {commit(width - KEY_STEP);}
    else if (event.key === "Home") {commit(minWidth);}
    else if (event.key === "End") {commit(maxWidth);}
    else {return;}
    event.preventDefault();
  };

  return (
    <aside className={`relative shrink-0 ${className}`} style={stacked ? undefined : { width }}>
      {children}
      {!stacked && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          aria-valuenow={width}
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          tabIndex={0}
          title="Drag to resize. Double-click to reset."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerEnter={() => setActive(true)}
          onPointerLeave={() => setActive(false)}
          onFocus={() => setActive(true)}
          onBlur={() => setActive(false)}
          onKeyDown={onKeyDown}
          onDoubleClick={() => commit(defaultWidth)}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            [side === "left" ? "right" : "left"]: -3,
            width: 6,
            cursor: "col-resize",
            zIndex: 20,
            touchAction: "none",
            background: active || drag.current ? "rgba(96, 165, 250, 0.55)" : "transparent",
            transition: "background 120ms",
          }}
        />
      )}
    </aside>
  );
}
