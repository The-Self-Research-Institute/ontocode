import React from 'react';
import type { VisualizationType } from '../types';

export interface ViewPresetsProps {
  styles: Record<string, React.CSSProperties>;
  visualizationType: VisualizationType;
  webglRenderer: boolean;
  webglSupported: boolean;
  outlineAvailable: boolean;
  outlineShown: boolean;
  loading: boolean;
  mayRefresh: boolean;
  onPresetOutline: () => void;
  onPresetNetwork: () => void;
  onPresetTree: () => void;
  onPresetVowl: () => void;
  onSetVisualizationType: (type: VisualizationType) => void;
}

const ABOVE_THE_LOADING_COVER: React.CSSProperties = { position: 'relative', zIndex: 101 };

const screenOf = ({ outlineShown, webglRenderer, visualizationType }: ViewPresetsProps): string =>
  outlineShown ? 'outline' : webglRenderer ? 'webgl' : visualizationType;

export function ViewPresets(props: ViewPresetsProps) {
  const { styles, outlineAvailable, loading, mayRefresh, onPresetOutline, onPresetNetwork, onPresetVowl, onPresetTree } = props;
  const presets = [
    { id: 'outline', screen: 'outline', label: 'List', open: onPresetOutline, title: 'List: every class in one long list, each below the group it belongs to' },
    { id: 'network', screen: 'webgl', label: 'Network', open: onPresetNetwork, title: 'Network: circles and lines, to see what a class is connected with' },
    { id: 'vowl', screen: 'vowl', label: 'VOWL', open: onPresetVowl, title: 'VOWL: a standard way of drawing for specialists (WebVOWL notation)' },
    { id: 'tree', screen: 'ontograph', label: 'Tree', open: onPresetTree, title: 'Tree: boxes from top to bottom, with the groups above a class and the kinds below it' }
  ];
  return (
    <div style={{
      display: 'flex', gap: '2px', alignItems: 'center', backgroundColor: 'var(--surface-2)', padding: '2px', borderRadius: '6px', border: '1px solid var(--border)',
      ...(loading && mayRefresh ? ABOVE_THE_LOADING_COVER : null)
    }}>
      {presets.filter(({ id }) => id !== 'outline' || outlineAvailable).map(({ id, screen, label, title, open }) => (
        <button key={id} data-testid={`graph-preset-${id}`} onClick={open} style={screen === screenOf(props) ? styles.btnActive : styles.btn} title={title}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function ViewModeSelect(props: ViewPresetsProps) {
  const { webglSupported, outlineAvailable, onPresetOutline, onPresetNetwork, onSetVisualizationType } = props;
  return (
    <select
      data-testid="graph-mode-select"
      value={screenOf(props)}
      onChange={({ target: { value } }) => {
        if (value === 'outline') onPresetOutline();
        else if (value === 'webgl') onPresetNetwork();
        else onSetVisualizationType(value as VisualizationType);
      }}
      style={{
        padding: '6px 12px',
        border: '1px solid var(--border)',
        borderRadius: '6px',
        fontSize: '13px',
        backgroundColor: 'var(--surface-1)',
        color: 'var(--text-primary)',
        cursor: 'pointer',
        width: '100%',
        fontWeight: 500
      }}
      title={`Switch layout — ${outlineAvailable ? 'List, ' : ''}Network, VOWL, or Hierarchy (Tree/Radial/Grid/Clustered)`}
    >
      {outlineAvailable && <option value="outline">List (all classes)</option>}
      <option value="webgl" disabled={!webglSupported}>Network (WebGL{webglSupported ? '' : ' — unavailable'})</option>
      <option value="vowl">VOWL</option>
      <option value="ontograph">Hierarchy (Tree Layout)</option>
    </select>
  );
}
