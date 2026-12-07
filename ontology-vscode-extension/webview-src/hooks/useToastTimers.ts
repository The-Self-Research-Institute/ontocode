import { useEffect, useRef } from "react";
import { readingTimeMs } from "../services/notificationService";

type Hold = "hover" | "focus";

interface TimedToast {
  id: string;
  type: "success" | "error" | "info" | "warning";
  message: string;
  duration?: number;
}

const MIN_AFTER_PAUSE_MS = 2000;

export function useToastTimers(toasts: TimedToast[], onDismiss: (id: string) => void) {
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const deadlines = useRef(new Map<string, number>());
  const paused = useRef(new Map<string, number>());
  const holds = useRef(new Map<string, Set<Hold>>());
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  const start = (id: string, duration: number) => {
    deadlines.current.set(id, Date.now() + duration);
    timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      deadlines.current.delete(id);
      dismiss.current(id);
    }, duration));
  };

  const hold = (id: string, reason: Hold) => {
    const reasons = holds.current.get(id) ?? new Set<Hold>();
    reasons.add(reason);
    holds.current.set(id, reasons);
    const timer = timers.current.get(id);
    if (!timer) {
      return;
    }
    clearTimeout(timer);
    timers.current.delete(id);
    paused.current.set(id, Math.max(0, (deadlines.current.get(id) ?? Date.now()) - Date.now()));
  };

  const release = (id: string, reason: Hold) => {
    const reasons = holds.current.get(id);
    reasons?.delete(reason);
    if (reasons && reasons.size > 0) {
      return;
    }
    holds.current.delete(id);
    const remaining = paused.current.get(id);
    if (remaining === undefined) {
      return;
    }
    paused.current.delete(id);
    start(id, Math.max(remaining, MIN_AFTER_PAUSE_MS));
  };

  useEffect(() => {
    const showing = new Set(toasts.map((toast) => toast.id));
    toasts.forEach((toast) => {
      if (!timers.current.has(toast.id) && !paused.current.has(toast.id)) {
        start(toast.id, toast.duration || readingTimeMs(toast.message, toast.type));
      }
    });
    timers.current.forEach((timer, id) => {
      if (!showing.has(id)) {
        clearTimeout(timer);
        timers.current.delete(id);
        deadlines.current.delete(id);
      }
    });
    [paused.current, holds.current].forEach((map) => {
      map.forEach((_value, id) => {
        if (!showing.has(id)) {
          map.delete(id);
        }
      });
    });
  }, [toasts]);

  useEffect(() => {
    const running = timers.current;
    return () => {
      running.forEach((timer) => clearTimeout(timer));
      running.clear();
    };
  }, []);

  return { hold, release };
}
