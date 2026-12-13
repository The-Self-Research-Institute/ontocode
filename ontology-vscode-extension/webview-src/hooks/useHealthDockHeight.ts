import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { localStorage } from "../utils/appStorage";

export const HEALTH_DOCK = { min: 40, step: 24 };
const STORAGE_KEY = "ontocode.healthDockHeight";

function readStored(): number | null {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value >= HEALTH_DOCK.min ? value : null;
  } catch {
    return null;
  }
}

export function clampDockHeight(wanted: number, natural: number): number {
  return Math.round(Math.min(Math.max(natural, HEALTH_DOCK.min), Math.max(HEALTH_DOCK.min, wanted)));
}

export function useHealthDockHeight(bodyRef: React.RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState<number | null>(readStored);
  const [shown, setShown] = useState(0);
  const [natural, setNatural] = useState(0);
  const cancelDrag = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    setShown(bodyRef.current?.offsetHeight ?? 0);
    setNatural(bodyRef.current?.scrollHeight ?? 0);
  });

  useLayoutEffect(() => () => cancelDrag.current?.(), []);

  const commit = useCallback((next: number | null) => {
    setHeight(next);
    try {
      if (next === null) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, String(next));
      }
    } catch {
      return;
    }
  }, []);

  const measure = useCallback(() => ({
    current: bodyRef.current?.offsetHeight ?? HEALTH_DOCK.min,
    full: bodyRef.current?.scrollHeight ?? HEALTH_DOCK.min,
  }), [bodyRef]);

  const settle = useCallback((wanted: number, full: number) => {
    const next = clampDockHeight(wanted, full);
    commit(next >= full ? null : next);
  }, [commit]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const body = bodyRef.current;
    if (event.button !== 0 || cancelDrag.current || !body) {
      return;
    }
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startY = event.clientY;
    const { current, full } = measure();
    const initialMax = body.style.maxHeight;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture?.(pointerId);

    const heightAt = (clientY: number) => clampDockHeight(current + startY - clientY, full);
    const cleanup = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", cancel);
      handle.removeEventListener("lostpointercapture", cancel);
      cancelDrag.current = null;
      if (handle.hasPointerCapture?.(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId === pointerId) {
        body.style.maxHeight = `${heightAt(next.clientY)}px`;
      }
    };
    const finish = (next: PointerEvent) => {
      if (next.pointerId === pointerId) {
        const wanted = heightAt(next.clientY);
        cleanup();
        body.style.maxHeight = initialMax;
        settle(wanted, full);
      }
    };
    const abort = () => {
      body.style.maxHeight = initialMax;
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
  }, [bodyRef, measure, settle]);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    const { current, full } = measure();
    const moves: Record<string, number> = {
      ArrowUp: current + HEALTH_DOCK.step,
      ArrowDown: current - HEALTH_DOCK.step,
      Home: full,
      End: HEALTH_DOCK.min,
    };
    if (Object.hasOwn(moves, event.key)) {
      event.preventDefault();
      cancelDrag.current?.();
      settle(moves[event.key], full);
    }
  }, [measure, settle]);

  const reset = useCallback(() => {
    cancelDrag.current?.();
    commit(null);
  }, [commit]);

  return { height, shown, natural, handle: { onPointerDown, onKeyDown, onDoubleClick: reset } };
}
