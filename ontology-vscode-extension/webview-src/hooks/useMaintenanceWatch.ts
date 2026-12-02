import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import { isDesktop } from '../utils/desktop';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  UNREACHABLE_NOTICE,
  forgetMaintenance,
  recallMaintenance,
  rememberMaintenance,
  setMaintenancePageShown,
} from '../utils/maintenanceNotice';

export const MAINTENANCE_POLL_MS = 30_000;
export const OUTAGE_BACKOFF_START_MS = 5_000;
export const OUTAGE_BACKOFF_MAX_MS = 60_000;
const PAGE_DEFAULT_MESSAGE = "We're performing scheduled maintenance. Please check back shortly.";

function startingMessage(initial?: string): string {
  if (initial && initial.trim() && initial !== UNREACHABLE_NOTICE) { return initial; }
  return recallMaintenance() ?? (initial === UNREACHABLE_NOTICE ? UNREACHABLE_NOTICE : PAGE_DEFAULT_MESSAGE);
}

export function useMaintenanceWatch(initialMessage?: string): { message: string; unreachable: boolean } {
  const [message, setMessage] = useState(() => startingMessage(initialMessage));

  useEffect(() => {
    if (isDesktop()) { return undefined; }
    setMaintenancePageShown(true);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const poll = async () => {
      let delay: number;
      try {
        const data: any = await apiClient.get('/api/maintenance/status');
        if (cancelled) { return; }
        if (!data?.active) {
          forgetMaintenance();
          window.location.reload();
          return;
        }
        const next = (typeof data.message === 'string' && data.message.trim()) || DEFAULT_MAINTENANCE_MESSAGE;
        rememberMaintenance(next);
        setMessage(next);
        failures = 0;
        delay = MAINTENANCE_POLL_MS;
      } catch {
        if (cancelled) { return; }
        const remembered = recallMaintenance();
        if (remembered) { setMessage(remembered); }
        delay = Math.min(OUTAGE_BACKOFF_MAX_MS, OUTAGE_BACKOFF_START_MS * 2 ** failures);
        failures += 1;
      }
      timer = setTimeout(poll, delay);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) { clearTimeout(timer); }
      setMaintenancePageShown(false);
    };
  }, []);

  return { message, unreachable: message === UNREACHABLE_NOTICE };
}
