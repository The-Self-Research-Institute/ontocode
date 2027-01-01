import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { around } from '../ExplainGraph';
import { SidebarGraph } from '../SidebarGraph';
import type { Content } from '../SidebarGraph';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const node = (id: string) => ({ id, label: id, type: 'class' as const });
const edge = (id: string, from: string, to: string, type: 'subClassOf' | 'disjointWith') => ({ id, from, to, type, label: type });

const content: Content = {
  nodes: ['Pony', 'Horse', 'Animal', 'Cart'].map(node),
  edges: [edge('e0', 'Pony', 'Horse', 'subClassOf'), edge('e1', 'Horse', 'Animal', 'subClassOf')],
  focus: 'Horse',
  why: { nodes: ['Horse', 'Cart'].map(node), edges: [{ ...edge('w0', 'Horse', 'Cart', 'disjointWith'), reason: { id: 'i', index: 2 } }], leftOut: 0 },
};

describe('the sidebar graph', () => {
  it('draws only what the name is directly connected to, parents above and children below', () => {
    const { layout, edges } = around(content.nodes, content.edges, 'Horse');
    const height = (id: string) => layout.boxes.get(id)!.y;
    expect(edges.map(e => e.id)).toEqual(['e0', 'e1']);
    expect(height('Animal')).toBeLessThan(height('Horse'));
    expect(height('Pony')).toBeGreaterThan(height('Horse'));
    expect(layout.boxes.has('Cart')).toBe(false);
  });

  it('switches between the reasons and the relationships, and a relationship leads to its line', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const onReason = vi.fn();
    act(() => root.render(<SidebarGraph content={content} onSelect={vi.fn()} onReason={onReason} />));
    expect(host.textContent).toContain('cannot overlap');
    act(() => { host.querySelector('[data-edge="w0"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onReason).toHaveBeenCalledWith({ id: 'i', index: 2 });
    act(() => { [...host.querySelectorAll('button')].find(b => b.textContent === 'Explore')!.click(); });
    expect(host.textContent).not.toContain('cannot overlap');
    expect(host.textContent).toContain('Animal');
    act(() => root.unmount());
    host.remove();
  });
});
