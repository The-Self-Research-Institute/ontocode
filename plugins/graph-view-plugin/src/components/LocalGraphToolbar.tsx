import React from 'react';
import { Crosshair, Eye, EyeOff, PauseCircle, PlayCircle, RotateCcw } from 'lucide-react';
import { nodeAccent } from '../utils/nodePalette';
import { NODE_KINDS } from './localGraphLayout';
import type { SimNode } from './localGraphLayout';

interface LocalGraphToolbarProps {
  depth: number;
  maxDepth: number;
  showLabels: boolean;
  paused: boolean;
  onDepth: (depth: number) => void;
  onToggleLabels: () => void;
  onTogglePaused: () => void;
  onReset: () => void;
}

export const LocalGraphToolbar: React.FC<LocalGraphToolbarProps> = ({
  depth,
  maxDepth,
  showLabels,
  paused,
  onDepth,
  onToggleLabels,
  onTogglePaused,
  onReset
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '6px 10px',
      borderBottom: '1px solid var(--border)',
      backgroundColor: 'var(--surface-1)',
      fontSize: 12,
      color: 'var(--text-primary)',
      flexShrink: 0
    }}
  >
    <Crosshair size={14} />
    <span style={{ fontWeight: 600 }}>Graph</span>
    <span style={{ color: 'var(--text-secondary)' }}>·</span>
    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ whiteSpace: 'nowrap' }}>Steps away</span>
      <input
        type="range"
        min={1}
        max={maxDepth}
        value={depth}
        onChange={(e) => onDepth(Number.parseInt(e.target.value, 10))}
        style={{ width: 80 }}
      />
      <span style={{ width: 14, textAlign: 'right' }}>{depth}</span>
    </label>
    <div style={{ flex: 1 }} />
    <button
      type="button"
      onClick={onToggleLabels}
      title={showLabels ? 'Hide labels' : 'Show labels'}
      style={iconBtn}
    >
      {showLabels ? <Eye size={14} /> : <EyeOff size={14} />}
    </button>
    <button
      type="button"
      onClick={onTogglePaused}
      title={paused ? 'Resume layout' : 'Pause layout'}
      style={iconBtn}
    >
      {paused ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
    </button>
    <button
      type="button"
      onClick={onReset}
      title="Reset layout & zoom"
      style={iconBtn}
    >
      <RotateCcw size={14} />
    </button>
  </div>
);

export const LocalGraphLegend: React.FC<{ nodes: SimNode[]; crowded: boolean; conflict: boolean }> = ({ nodes, crowded, conflict }) => (
  <div data-testid="graph-legend" style={legendRow}>
    {NODE_KINDS.filter(([kind]) => nodes.some(n => n.type === kind)).map(([kind, title]) => (
      <span key={kind} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 9, height: 9, borderRadius: 9, background: nodeAccent(kind) }} />
        {title}
      </span>
    ))}
    {conflict && (
      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span style={{ width: 16, borderTop: '3px dashed var(--vscode-errorForeground, #b42318)' }} />
        Conflict
      </span>
    )}
    {crowded && <span>Point at a circle to read its links</span>}
  </div>
);

const iconBtn: React.CSSProperties = {
  border: '1px solid var(--border)',
  background: 'var(--surface-1)',
  borderRadius: 4,
  padding: '2px 4px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  color: 'var(--text-primary)'
};

const legendRow: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '2px 14px',
  padding: '5px 10px',
  fontSize: 12,
  color: 'var(--text-primary)',
  flexShrink: 0
};
