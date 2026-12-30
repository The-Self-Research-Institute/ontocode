import { describe, expect, it } from 'vitest';
import { firstOfRing, groupsOf } from './GroupsFirst';

const cls = (id: string) => ({ id, type: 'class', label: id });
const epitopes = Array.from({ length: 70 }, (_, i) => `e${i}`);
const nodes = ['g1', 'g2', 'lone', ...epitopes].map(cls);
const edges = epitopes.map((id, i) => ({ from: id, to: i < 40 ? 'g1' : 'g2', type: 'restriction' }));

describe('groupsOf', () => {
  it('shows the classes others point to, with how many', () => {
    const groups = groupsOf(nodes, edges)!;
    expect([...groups.shown]).toEqual(['g1', 'g2']);
    expect(groups.counts.get('g1')).toBe(40);
    expect(groups.found).toBe(2);
  });

  it('counts a class once for a group it reaches twice', () => {
    const twice = [...edges, { from: 'e0', to: 'g1', type: 'subClassOf' }];
    expect(groupsOf(nodes, twice)!.counts.get('g1')).toBe(40);
  });

  it('counts named relations and sameness from either end, but not "can never be both"', () => {
    const more = [...edges, { from: 'g1', to: 'lone', type: 'propertyRelation' }, { from: 'g1', to: 'g2', type: 'equivalentClass' }, { from: 'g2', to: 'lone', type: 'disjointWith' }];
    const groups = groupsOf(nodes, more)!;
    expect(groups.counts.get('g1')).toBe(42);
    expect(groups.counts.get('g2')).toBe(31);
  });

  it('shows only the biggest ones up to the limit', () => {
    const third = [...edges, ...epitopes.slice(0, 5).map(id => ({ from: id, to: 'lone', type: 'restriction' }))];
    const groups = groupsOf(nodes, third, 2)!;
    expect([...groups.shown]).toEqual(['g1', 'g2']);
    expect(groups.found).toBe(3);
  });

  it('leaves a small drawing as it is', () => {
    expect(groupsOf(nodes.slice(0, 40), edges)).toBeNull();
  });

  it('leaves a drawing with no groups as it is', () => {
    expect(groupsOf(nodes, [])).toBeNull();
  });
});

describe('firstOfRing', () => {
  it('keeps the centre and the first names up to the limit', () => {
    const ring = new Set(['g', 'e10', 'e2', 'e1']);
    expect([...firstOfRing(ring, 'g', 2, ring.size ? [...ring].map(cls) : [])]).toEqual(['g', 'e1', 'e2']);
  });
});
