import { localStorage } from "./appStorage";
import { isDesktop } from './desktop';

const STORAGE_KEY = 'ontocode.maintenanceNotice';
const PROBE_COOLDOWN_MS = 30_000;
const PROBE_RETRY_MS = 5_000;
const GENERIC_PROBE_ATTEMPTS = 3;

export const MAINTENANCE_MEMORY_MAX_AGE_MS = 3 * 60 * 60 * 1000;
export const DEFAULT_MAINTENANCE_MESSAGE = 'System is under maintenance.';
export const UNREACHABLE_NOTICE = "OntoCode can't be reached right now. Retrying…";

export interface ServerFailure {
  status?: number;
  data?: any;
  code?: string;
}

type ProbeResult = 'down' | 'up' | { message: string };

let probing = false;
let lastProbeAt = 0;
let pageShown = false;

export function rememberMaintenance(message: string, now: number = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ message, at: now }));
  } catch {
    return;
  }
}

export function recallMaintenance(now: number = Date.now()): string | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || typeof parsed.message !== 'string' || typeof parsed.at !== 'number') { return null; }
    const age = now - parsed.at;
    return age >= 0 && age < MAINTENANCE_MEMORY_MAX_AGE_MS ? parsed.message : null;
  } catch {
    return null;
  }
}

export function forgetMaintenance(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

export function setMaintenancePageShown(shown: boolean): void {
  pageShown = shown;
}

export function isUnreachableFailure({ status, code }: ServerFailure): boolean {
  if (status === 502 || status === 503 || status === 504) { return true; }
  return !status && (code === undefined || code === 'ERR_NETWORK');
}

export function maintenanceMessageOf(data: any): string | null {
  if (data?.maintenance !== true) { return null; }
  const text = data.message || data.error;
  return typeof text === 'string' && text.trim() ? text : DEFAULT_MAINTENANCE_MESSAGE;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function probeStatus(probe: () => Promise<any>): Promise<ProbeResult> {
  try {
    const data = await probe();
    if (!data?.active) { return 'up'; }
    return { message: (typeof data.message === 'string' && data.message.trim()) || DEFAULT_MAINTENANCE_MESSAGE };
  } catch (error: any) {
    const flagged = error?.status === 503 ? maintenanceMessageOf(error?.data) : null;
    if (flagged) { return { message: flagged }; }
    return isUnreachableFailure(error ?? {}) || (error?.status ?? 0) >= 500 ? 'down' : 'up';
  }
}

async function confirmOutage(onMaintenance: (message: string) => void, probe: () => Promise<any>): Promise<void> {
  probing = true;
  try {
    const attempts = recallMaintenance() ? 1 : GENERIC_PROBE_ATTEMPTS;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) { await pause(PROBE_RETRY_MS * attempt); }
      const result = await probeStatus(probe);
      if (result === 'up') {
        forgetMaintenance();
        return;
      }
      if (result !== 'down') {
        rememberMaintenance(result.message);
        onMaintenance(result.message);
        return;
      }
    }
    const remembered = recallMaintenance();
    if (!remembered && typeof navigator !== 'undefined' && navigator.onLine === false) { return; }
    onMaintenance(remembered ?? UNREACHABLE_NOTICE);
  } finally {
    probing = false;
    lastProbeAt = Date.now();
  }
}

export function routeServerFailure(
  failure: ServerFailure,
  onMaintenance: (message: string) => void,
  probe: () => Promise<any>,
): void {
  const flagged = failure.status === 503 ? maintenanceMessageOf(failure.data) : null;
  if (flagged) {
    rememberMaintenance(flagged);
    onMaintenance(flagged);
    return;
  }
  if (pageShown || probing || isDesktop() || !isUnreachableFailure(failure)) { return; }
  if (Date.now() - lastProbeAt < PROBE_COOLDOWN_MS) { return; }
  void confirmOutage(onMaintenance, probe);
}
