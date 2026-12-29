import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useSlow } from '../hooks/useSlow';
import { buttonStyle } from './GraphLoadStatus';

export const SLOW_AFTER_MS = 15_000;

export function SlowLoadHelp({ onRetry }: { onRetry?: () => void }) {
  if (!useSlow(true, SLOW_AFTER_MS)) return null;
  return (
    <div data-testid="graph-loading-slow" style={{ marginTop: 10, padding: '0 16px', maxWidth: 380, fontSize: 12.5, lineHeight: 1.5, textAlign: 'center', pointerEvents: 'auto' }}>
      <div>Still waiting for the server. A large ontology can take a few minutes the first time.</div>
      {onRetry && <button type="button" style={{ ...buttonStyle, marginTop: 8 }} onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function GraphLoading({ style, onRetry }: { style: React.CSSProperties; onRetry?: () => void }) {
  return (
    <div style={style} role="status" data-testid="graph-loading">
      <RefreshCw size={32} className="spinning" />
      <div style={{ marginTop: '12px' }}>Loading graph...</div>
      <SlowLoadHelp onRetry={onRetry} />
    </div>
  );
}
