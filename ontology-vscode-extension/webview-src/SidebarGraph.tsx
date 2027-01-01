import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { OntologyEdge, OntologyNode } from '../../plugins/graph-view-plugin/src/types';
import { Drawing, around, statementLayout } from './ExplainGraph';
import type { DrawnEdge } from './ExplainGraph';

export interface Content {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  focus: string | null;
  why?: { nodes: OntologyNode[]; edges: DrawnEdge[]; leftOut: number } | null;
  looked?: string | null;
}

const WIDE = 2.5;

const DOTS: CSSProperties = {
  flex: 1,
  minHeight: 0,
  display: 'flex',
  padding: 6,
  backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1.2px)',
  backgroundSize: '16px 16px',
};

export function SidebarGraph({ content, onSelect, onReason }: {
  content: Content;
  onSelect: (node: OntologyNode) => void;
  onReason: (reason: { id: string; index: number }) => void;
}) {
  const [exploring, setExploring] = useState(false);
  const { why, focus, looked } = content;
  const canvas = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') { return; }
    const watch = new ResizeObserver(([{ contentRect }]) => setWide(contentRect.width > contentRect.height * WIDE));
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (looked) { setExploring(false); } }, [looked, content]);
  const explaining = Boolean(why) && !exploring;
  const near = !explaining && focus ? around(content.nodes, content.edges, focus, wide) : null;
  const name = content.nodes.find(node => node.id === focus)?.label;

  let drawing: ReactNode;
  if (why && explaining) {
    drawing = <Drawing key={'why ' + focus} layout={statementLayout(why.nodes, why.edges, wide)} sideways={wide} edges={why.edges} focus={focus} conflicts looked={looked}
      label="The statements behind this problem" onSelect={onSelect} onEdge={edge => edge.reason && onReason(edge.reason)} />;
  } else if (near && near.layout.boxes.size) {
    drawing = <Drawing key={'near ' + focus} layout={near.layout} sideways={wide} edges={near.edges} focus={focus} conflicts={false}
      label={`Direct relationships of ${name}`} onSelect={onSelect} />;
  } else {
    drawing = <p style={{ margin: 'auto', color: 'var(--text-secondary)' }}>Choose a name in the list on the left to see how it is connected.</p>;
  }

  const footer = explaining
    ? why && why.leftOut > 0 ? `${why.leftOut === 1 ? '1 statement is' : why.leftOut + ' statements are'} only written in the Problem panel` : ''
    : near
      ? near.more ? `${near.more} more not drawn` : near.edges.length ? 'Direct relationships' : 'The file connects this name to nothing else'
      : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', padding: '5px 12px', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
        <strong>{name ?? 'Graph'}</strong>
        {why && (
          <div role="group" aria-label="Graph mode" style={{ display: 'flex', gap: 2, padding: 2, border: '1px solid var(--border)', borderRadius: 5 }}>
            <button type="button" style={modeStyle(explaining)} aria-pressed={explaining} onClick={() => setExploring(false)}>Explain problem</button>
            <button type="button" style={modeStyle(!explaining)} aria-pressed={!explaining} onClick={() => setExploring(true)}>Explore</button>
          </div>
        )}
      </div>
      <div ref={canvas} style={DOTS}>{drawing}</div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap', padding: '4px 12px 6px', fontSize: 12, color: 'var(--text-secondary)' }}>
        {explaining && <span><span style={{ color: 'var(--vscode-errorForeground)' }}>┄┄</span> Conflict</span>}
        {explaining && <span><span style={{ color: 'var(--vscode-focusBorder)' }}>━━</span> Selected step</span>}
        {footer && <span>{footer}</span>}
      </div>
    </div>
  );
}

function modeStyle(on: boolean): CSSProperties {
  return {
    border: 0,
    borderRadius: 3,
    padding: '2px 10px',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: on ? 600 : 400,
    color: on ? 'var(--vscode-button-foreground)' : 'var(--text-primary)',
    background: on ? 'var(--vscode-button-background)' : 'transparent',
  };
}
