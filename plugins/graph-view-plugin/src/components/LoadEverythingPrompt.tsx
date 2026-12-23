import React from 'react';
import { GRAPH_LIST_LIMIT } from '../services/graphLoad';

export type FullLoadReason = 'expand' | 'webvowl';

interface Props {
  total: number;
  reason: FullLoadReason;
  onConfirm: () => void;
  onCancel: () => void;
}

const button: React.CSSProperties = {
  padding: '4px 12px', border: '1px solid var(--border, #6b7280)', borderRadius: 6, background: 'transparent',
  color: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap'
};

export function LoadEverythingPrompt({ total, reason, onConfirm, onCancel }: Props) {
  const all = total.toLocaleString('en-US');
  const most = GRAPH_LIST_LIMIT.toLocaleString('en-US');
  const what = total > GRAPH_LIST_LIMIT
    ? `This ontology has ${all} classes. Only the first ${most} can be ${reason === 'expand' ? 'shown' : 'exported'} at once, and it can take a while.`
    : `This ontology has ${all} classes. ${reason === 'expand' ? 'Showing' : 'Exporting'} them all can take a while.`;
  return (
    <div
      role="alertdialog"
      aria-label="Load the whole ontology"
      data-testid="graph-load-everything"
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '6px 12px', fontSize: 12,
        background: 'var(--surface-1)', color: 'var(--text-primary, inherit)', borderBottom: '1px solid var(--border, #d1d5db)'
      }}
    >
      <span style={{ flex: '1 1 160px' }}>{what}</span>
      <button type="button" style={button} onClick={onConfirm}>{reason === 'expand' ? 'Load and show' : 'Load and export'}</button>
      <button type="button" style={button} onClick={onCancel}>Cancel</button>
    </div>
  );
}
