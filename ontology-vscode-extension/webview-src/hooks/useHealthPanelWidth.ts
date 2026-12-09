import { localStorage } from "../utils/appStorage"; import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";

export const HEALTH_PANEL = { min: 320, initial: 420, max: 760, mainMin: 720, step: 24 };
const STORAGE_KEY = "ontocode.healthPanelWidth";
const WIDTH_VAR = "--health-panel-width";

export interface HealthPanelLayout {
  width: number;
  min: number;
  max: number;
  docked: boolean;
  full: boolean;
}

export function healthPanelLayout(wanted: number, viewport: number): HealthPanelLayout {
  if (viewport < 640) {
    return { width: viewport, min: viewport, max: viewport, docked: false, full: true };
  }
  const room = viewport - HEALTH_PANEL.mainMin;
  const docked = room >= HEALTH_PANEL.min;
  const max = Math.min(HEALTH_PANEL.max, docked ? room : viewport - 48);
  const width = Math.round(Math.min(max, Math.max(HEALTH_PANEL.min, wanted)));
  return { width, min: HEALTH_PANEL.min, max, docked, full: false };
}

function readStored(): number {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value > 0 ? value : HEALTH_PANEL.initial;
  } catch {
    return HEALTH_PANEL.initial;
  }
}

export function useHealthPanelWidth(open: boolean) {
  const [wanted, setWanted] = useState(readStored);
  const [viewport, setViewport] = useState(() => window.innerWidth);
  const layout = healthPanelLayout(wanted, viewport);
  const cancelDrag = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useLayoutEffect(() => {
    document.body.style.setProperty(WIDTH_VAR, `${layout.width}px`);
  }, [layout.width]);

  useLayoutEffect(() => {
    document.body.classList.toggle("health-docked", open && layout.docked);
    return () => document.body.classList.remove("health-docked");
  }, [open, layout.docked]);

  useLayoutEffect(() => () => cancelDrag.current?.(), [open, viewport]);

  useEffect(() => () => {
    document.body.style.removeProperty(WIDTH_VAR);
  }, []);

  const commit = useCallback((next: number) => {
    setWanted(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      return;
    }
  }, []);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || cancelDrag.current || layout.min === layout.max) {
      return;
    }
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const initial = layout.width;
    let latest = initial;
    let frame: number | null = null;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(pointerId);
    document.body.classList.add("health-panel-dragging");

    const widthAt = (clientX: number) =>
      healthPanelLayout(initial + startX - clientX, window.innerWidth).width;
    const paint = (width: number) => {
      document.body.style.setProperty(WIDTH_VAR, `${width}px`);
      handle.setAttribute("aria-valuenow", String(width));
    };
    const cleanup = () => {
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
      }
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", cancel);
      handle.removeEventListener("lostpointercapture", cancel);
      document.body.classList.remove("health-panel-dragging");
      cancelDrag.current = null;
      if (handle.hasPointerCapture?.(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) {
        return;
      }
      latest = widthAt(next.clientX);
      if (frame === null) {
        frame = window.requestAnimationFrame(() => {
          frame = null;
          paint(latest);
        });
      }
    };
    const finish = (next: PointerEvent) => {
      if (next.pointerId === pointerId) {
        const width = widthAt(next.clientX);
        paint(width);
        cleanup();
        if (width !== initial) {
          commit(width);
        }
      }
    };
    const abort = () => {
      paint(initial);
      cleanup();
    };
    const cancel = (next: PointerEvent) => {
      if (next.pointerId === pointerId) {
        abort();
      }
    };
    cancelDrag.current = abort;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", cancel);
    handle.addEventListener("lostpointercapture", cancel);
  }, [commit, layout.min, layout.max, layout.width]);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    const moves: Record<string, number> = {
      ArrowLeft: layout.width + HEALTH_PANEL.step,
      ArrowRight: layout.width - HEALTH_PANEL.step,
      Home: layout.min,
      End: layout.max,
    };
    if (Object.hasOwn(moves, event.key)) {
      event.preventDefault();
      cancelDrag.current?.();
      commit(healthPanelLayout(moves[event.key], window.innerWidth).width);
    }
  }, [commit, layout.width, layout.min, layout.max]);

  const reset = useCallback(() => {
    cancelDrag.current?.();
    commit(HEALTH_PANEL.initial);
  }, [commit]);

  return { layout, handle: { onPointerDown, onKeyDown, onDoubleClick: reset } };
}

export type HealthPanelResize = ReturnType<typeof useHealthPanelWidth>;
