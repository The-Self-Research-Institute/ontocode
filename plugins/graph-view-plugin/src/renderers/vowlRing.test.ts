import { describe, expect, it } from 'vitest';
import { familiesOf, familyFills, placeRing, ruledWith, type Ringed } from './vowlRing';

const make = (count: number): Ringed[] => Array.from({ length: count + 1 }, (_, i) => ({ id: `n${i}`, type: 'class', label: `class ${i}` }));
const spokes = (count: number) => Array.from({ length: count }, (_, i) => ({ from: `n${i + 1}`, to: 'n0', type: 'subClassOf' }));
const radius = () => 40;
const closest = (nodes: Ringed[]) => Math.min(...nodes.flatMap((a, i) => nodes.slice(i + 1).map(b => Math.hypot(a.x! - b.x!, a.y! - b.y!))));

describe('a class with its neighbours around it', () => {
  it.each([1, 7, 22, 60, 200])('keeps %i circles apart around the centre', count => {
    const nodes = make(count);
    expect(placeRing(nodes, spokes(count), 'n0', radius, { x: 500, y: 300 }, new Map())).toBe(true);
    expect([nodes[0].fx, nodes[0].fy]).toEqual([500, 300]);
    expect(closest(nodes)).toBeGreaterThanOrEqual(80);
  });

  it('puts classes two steps away further out', () => {
    const nodes = make(2);
    placeRing(nodes, [{ from: 'n1', to: 'n0' }, { from: 'n2', to: 'n1' }], 'n0', radius, { x: 0, y: 0 }, new Map());
    const out = (n: Ringed) => Math.hypot(n.x!, n.y!);
    expect(out(nodes[2])).toBeGreaterThan(out(nodes[1]));
  });

  it('does nothing when the chosen class is not drawn', () => {
    const nodes = make(2);
    expect(placeRing(nodes, [], 'gone', radius, { x: 0, y: 0 }, new Map())).toBe(false);
    expect(nodes[1].fx).toBeUndefined();
  });

  it('gives each family one colour, and none when there is only one family', () => {
    const nodes = make(3);
    const families = familiesOf([{ from: 'n1', to: 'a', type: 'subClassOf' }, { from: 'n2', to: 'a', type: 'subClassOf' }, { from: 'n3', to: 'b', type: 'subClassOf' }]);
    const fills = familyFills(nodes, 'n0', families);
    expect(fills.get('n1')).toBe(fills.get('n2'));
    expect(fills.get('n1')).not.toBe(fills.get('n3'));
    expect(familyFills(nodes.slice(0, 3), 'n0', families).size).toBe(0);
  });
});

describe('classes joined to the chosen one by a rule', () => {
  it('lists the other end of its own rules only', () => {
    const edges = [{ from: 'a', to: 'b', type: 'restriction' }, { from: 'c', to: 'a', type: 'disjointWith' }, { from: 'b', to: 'd', type: 'restriction' }, { from: 'a', to: 'e', type: 'subClassOf' }];
    expect(ruledWith('a', edges)).toEqual(['b', 'c']);
  });
});

describe('a small set of neighbours', () => {
  it('stays on one ring', () => {
    const nodes = Array.from({ length: 23 }, (_, i) => ({ id: `n${i}` } as Ringed));
    placeRing(nodes, nodes.slice(1).map(n => ({ from: n.id, to: 'n0' })), 'n0', () => 60, { x: 0, y: 0 }, new Map());
    const rings = new Set(nodes.slice(1).map(n => Math.round(Math.hypot(n.x! / 1.35, n.y!))));
    expect(rings.size).toBe(1);
  });
});
