import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const buttonStyle: React.CSSProperties = {
  padding: '4px 12px',
  border: '1px solid var(--border, #6b7280)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
  whiteSpace: 'nowrap'
};

interface GraphLoadErrorPanelProps {
  message: string;
  style: React.CSSProperties;
  onRetry?: () => void;
  onClose?: () => void;
}

export function GraphLoadErrorPanel({ message, style, onRetry, onClose }: GraphLoadErrorPanelProps) {
  return (
    <div style={{ ...style, flexWrap: 'wrap', maxWidth: 'calc(100% - 32px)', boxSizing: 'border-box' }} role="alert">
      <AlertTriangle size={20} color="#ef4444" />
      <div style={{ flex: '1 1 140px' }}>{message}</div>
      {onRetry && <button type="button" style={buttonStyle} onClick={onRetry}>Try again</button>}
      {onClose && <button type="button" style={buttonStyle} onClick={onClose}>Close</button>}
    </div>
  );
}

export function GraphLoadNotice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div
      role="status"
      data-testid="graph-load-notice"
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 12px', fontSize: 12,
        background: 'var(--surface-1)', color: 'var(--text-primary, inherit)', borderBottom: '1px solid var(--border, #d1d5db)'
      }}
    >
      <span style={{ flex: '1 1 160px' }}>{text}</span>
      {onRetry && <button type="button" style={buttonStyle} onClick={onRetry}>Try again</button>}
    </div>
  );
}
