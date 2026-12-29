import { describe, expect, it } from 'vitest';
import { visibilityAround } from './HierarchicalLazyLoading';

const node = (id: string, type = 'class') => ({ id, label: id, type }) as any;
const under = (child: string, parent: string) => ({ id: `${child}-${parent}`, from: child, to: parent, type: 'subClassOf' }) as any;
const many = (count: number, name: string) => Array.from({ length: count }, (_, i) => `${name} ${i}`);

describe('a drawing that goes back from everything to a few nodes', () => {
  const chain = ['top', 'group', 'chosen'];
  const crowd = many(1990, 'other');
  const kinds = many(27, 'kind');
  const nodes = [...chain, 'second group', ...crowd, ...kinds].map(id => node(id));
  const edges = [under('group', 'top'), under('chosen', 'group'), under('second group', 'top'), under('chosen', 'second group'), ...crowd.map(id => under(id, 'top')), ...kinds.map(id => under(id, 'chosen'))];

  it('starts as on the first visit when nothing is chosen', () => {
    const { visible } = visibilityAround(nodes, edges, null);
    expect(visible.size).toBeGreaterThan(0);
    expect(visible.size).toBeLessThan(50);
    expect(visible.has('chosen')).toBe(false);
  });

  it('keeps the chosen class with the way to it, all its groups and its kinds', () => {
    const { visible, expanded } = visibilityAround(nodes, edges, 'chosen');
    expect([...chain, 'second group', ...kinds].filter(id => !visible.has(id))).toEqual([]);
    expect(chain.filter(id => !expanded.has(id))).toEqual([]);
    expect(visible.size).toBeLessThan(90);
  });

  it('leaves a very wide branch closed', () => {
    const wide = many(300, 'member');
    const { visible, expanded } = visibilityAround([...nodes, ...wide.map(id => node(id))], [...edges, ...wide.map(id => under(id, 'chosen'))], 'chosen');
    expect(visible.has('chosen')).toBe(true);
    expect(expanded.has('chosen')).toBe(false);
    expect(visible.size).toBeLessThan(90);
  });
});
