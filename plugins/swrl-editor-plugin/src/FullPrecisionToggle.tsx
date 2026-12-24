import React, { useSyncExternalStore } from 'react';
import { rt } from './resultsTheme';

const STORAGE_KEY = 'ontocode.swrl.fullPrecision';
const listeners = new Set<() => void>();

function readStored(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

let current = readStored();

export function fullPrecisionOn(): boolean {
  return current;
}

export function setFullPrecision(on: boolean): void {
  current = on;
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'true' : 'false');
  } catch {
    current = on;
  }
  listeners.forEach(listener => listener());
}

export function withFullPrecision(path: string, applicable = true): string {
  if (!current || !applicable) return path;
  return path + (path.includes('?') ? '&' : '?') + 'fullPrecision=true';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function FullPrecisionToggle(): React.ReactElement {
  const on = useSyncExternalStore(subscribe, fullPrecisionOn);
  return (
    <label
      className="flex items-center gap-1.5 text-xs cursor-pointer select-none"
      style={rt.label}
      title="Show sin, cos and tan to 100 digits instead of about 15. Applies to the next run."
    >
      <input
        type="checkbox"
        checked={on}
        onChange={event => setFullPrecision(event.target.checked)}
        aria-label="Full precision"
      />
      Full precision (sin, cos, tan)
    </label>
  );
}
