import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalGraphView } from '../../plugins/graph-view-plugin/src/components/LocalGraphView';
import type { OntologyEdge, OntologyNode } from '../../plugins/graph-view-plugin/src/types';
import { SidebarGraph } from './SidebarGraph';
import type { Content } from './SidebarGraph';

declare function acquireVsCodeApi(): { postMessage(message: { type: string; id?: string; index?: number }): void };

const vscode = acquireVsCodeApi();
const EMPTY: Content = { nodes: [], edges: [], focus: null };

function followTheme(): void {
  const { className } = document.body;
  const dark = /vscode-(dark|high-contrast)/.test(className) && !/vscode-(light|high-contrast-light)/.test(className);
  document.documentElement.classList.toggle('dark', dark);
}

function LocalGraph({ large }: { large: boolean }) {
  const [content, setContent] = useState(EMPTY);
  useEffect(() => {
    const show = (event: MessageEvent<Content>) => setContent(event.data);
    window.addEventListener('message', show);
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', show);
  }, []);
  const select = ({ id }: { id: string }) => vscode.postMessage({ type: 'select', id });
  if (large) {
    return <LocalGraphView nodes={content.nodes as OntologyNode[]} edges={content.edges as OntologyEdge[]} focusNodeId={content.focus}
      initialDepth={1} maxDepth={4} showToolbar onSelect={select} onActivate={select} />;
  }
  return <SidebarGraph content={content} onSelect={select} onReason={({ id, index }) => vscode.postMessage({ type: 'reason', id, index })} />;
}

followTheme();
new MutationObserver(followTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
createRoot(document.getElementById('root')!).render(<LocalGraph large={document.body.dataset.large === 'true'} />);
