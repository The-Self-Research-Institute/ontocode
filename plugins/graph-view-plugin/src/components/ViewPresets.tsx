import React from 'react';
import type { VisualizationType } from '../types';

export interface ViewPresetsProps {
  styles: Record<string, React.CSSProperties>;
  visualizationType: VisualizationType;
  webglRenderer: boolean;
  webglSupported: boolean;
  outlineAvailable: boolean;
  outlineShown: boolean;
  onPresetOutline: () => void;
  onPresetNetwork: () => void;
  onPresetTree: () => void;
  onPresetVowl: () => void;
  onSetVisualizationType: (type: VisualizationType) => void;
}

const screenOf = ({ outlineShown, webglRenderer, visualizationType }: ViewPresetsProps): string =>
  outlineShown ? 'outline' : webglRenderer ? 'webgl' : visualizationType;

export function ViewPresets(props: ViewPresetsProps) {
  const { styles, outlineAvailable, onPresetOutline, onPresetNetwork, onPresetVowl, onPresetTree } = props;
  const presets = [
    { id: 'outline', screen: 'outline', label: 'Outline', open: onPresetOutline, title: 'Outline view — every class as a dot joined to its parent; scroll through all of them' },
    { id: 'network', screen: 'webgl', label: 'Network', open: onPresetNetwork, title: 'Network view — force-directed graph on the WebGL engine (modules, focus, ask)' },
    { id: 'vowl', screen: 'vowl', label: 'VOWL', open: onPresetVowl, title: 'VOWL view — WebVOWL notation for classes, properties and datatypes' },
    { id: 'tree', screen: 'ontograph', label: 'Tree', open: onPresetTree, title: 'Tree view — class hierarchy layout (OntoCode hierarchy style)' }
  ];
  return (
    <div style={{ display: 'flex', gap: '2px', alignItems: 'center', backgroundColor: 'var(--surface-2)', padding: '2px', borderRadius: '6px', border: '1px solid var(--border)' }}>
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
      title={`Switch layout — ${outlineAvailable ? 'Outline, ' : ''}Network, VOWL, or Hierarchy (Tree/Radial/Grid/Clustered)`}
    >
      {outlineAvailable && <option value="outline">Outline (scroll through all classes)</option>}
      <option value="webgl" disabled={!webglSupported}>Network (WebGL{webglSupported ? '' : ' — unavailable'})</option>
      <option value="vowl">VOWL</option>
      <option value="ontograph">Hierarchy (Tree Layout)</option>
    </select>
  );
}
