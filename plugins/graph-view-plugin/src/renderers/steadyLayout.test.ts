import { describe, expect, it } from 'vitest';
import type { OntologyEdge, OntologyNode } from '../types';
import { layoutAll, layoutKeeping, NODE_ROOM, type Point } from './steadyLayout';

const cls = (id: string): OntologyNode => ({ id, label: `Class ${id}`, type: 'class' }) as OntologyNode;
const sub = (from: string, to: string, type = 'subClassOf'): OntologyEdge => ({ id: `${from}-${type}-${to}`, from, to, type, label: '' }) as OntologyEdge;

const tree = (size: number, perParent: (i: number) => number) => {
  const nodes = [cls('n0')];
  const edges: OntologyEdge[] = [];
  let parent = 0;
  let room = perParent(0);
  for (let i = 1; i < size; i++) {
    while (room === 0) room = perParent(++parent);
    nodes.push(cls(`n${i}`));
    edges.push(sub(`n${i}`, `n${parent}`));
    room--;
  }
  return { nodes, edges };
};

const closest = (points: Point[]) => {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) best = Math.min(best, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
  }
  return best;
};

describe('layoutAll', () => {
  it.each([
    ['a wide class', 400, (i: number) => (i === 0 ? 399 : 0)],
    ['a chain', 60, () => 1],
    ['a bushy tree', 900, (i: number) => [6, 0, 3, 9, 1][i % 5]]
  ])('gives every class its own room in %s', (_name, size, perParent) => {
    const { nodes, edges } = tree(size, perParent);
    const { positions } = layoutAll(nodes, edges);

    expect(positions.size).toBe(size);
    expect(closest([...positions.values()])).toBeGreaterThan(NODE_ROOM);
  });

  it('gives the same picture every time, whatever order the classes arrive in', () => {
    const { nodes, edges } = tree(200, i => (i % 3) + 1);
    const again = layoutAll([...nodes].reverse(), [...edges].reverse());

    expect(Object.fromEntries(again.positions)).toEqual(Object.fromEntries(layoutAll(nodes, edges).positions));
  });

  it('places loops, two parents, other links and lonely classes once', () => {
    const nodes = ['a', 'b', 'c', 'd', 'lonely', 'person'].map(cls);
    const edges = [sub('a', 'b'), sub('b', 'a'), sub('c', 'a'), sub('c', 'b'), sub('d', 'c', 'restriction'), sub('person', 'd', 'instanceOf'), sub('a', 'a'), sub('a', 'missing')];
    const { positions, depths } = layoutAll(nodes, edges);

    expect([...positions.keys()].sort()).toEqual(nodes.map(n => n.id).sort());
    expect([...positions.values()].every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(depths.size).toBe(6);
    expect(closest([...positions.values()])).toBeGreaterThan(NODE_ROOM);
  });

  it('stays compact for a deep ontology and keeps lonely items out of the way', () => {
    const deep = tree(600, i => [3, 1, 2, 0][i % 4] || (i < 500 ? 1 : 0));
    const lonely = Array.from({ length: 40 }, (_, i) => cls(`lonely${i}`));
    const points = [...layoutAll([...deep.nodes, ...lonely], deep.edges).positions.values()];

    expect(points.length).toBe(640);
    expect(closest(points)).toBeGreaterThan(NODE_ROOM);
    const depth = Math.max(...layoutAll(deep.nodes, deep.edges).depths.values());
    expect(Math.max(...points.map(p => Math.abs(p.x)))).toBeLessThan((depth + 2) * 400);
  });

  it('copes with nothing to place and with a very deep chain', () => {
    expect(layoutAll([], []).positions.size).toBe(0);
    const { nodes, edges } = tree(5000, () => 1);
    expect(layoutAll(nodes, edges).positions.size).toBe(5000);
  });
});

describe('layoutKeeping', () => {
  const base = tree(120, i => (i % 4) + 1);
  const shown = layoutAll(base.nodes, base.edges).positions;
  const more = (parent: string, count: number) => ({
    nodes: Array.from({ length: count }, (_, i) => cls(`${parent}-new${i}`)),
    edges: Array.from({ length: count }, (_, i) => sub(`${parent}-new${i}`, parent))
  });

  it('never moves a class that is already on screen', () => {
    const added = more('n7', 20);
    const next = layoutKeeping([...base.nodes, ...added.nodes], [...base.edges, ...added.edges], shown);

    shown.forEach((point, id) => expect(next.positions.get(id)).toEqual(point));
    expect(next.positions.size).toBe(140);
    expect(closest([...next.positions.values()])).toBeGreaterThan(NODE_ROOM);
    added.nodes.forEach(n => expect(next.anchors.get(n.id)).toBe('n7'));
  });

  it('puts new classes near the clicked one', () => {
    const added = more('n119', 20);
    const next = layoutKeeping([...base.nodes, ...added.nodes], [...base.edges, ...added.edges], shown);
    const center = shown.get('n119')!;

    added.nodes.forEach(n => {
      const at = next.positions.get(n.id)!;
      expect(Math.hypot(at.x - center.x, at.y - center.y)).toBeLessThan(NODE_ROOM * 12);
    });
  });

  it('brings a closed branch back to the same places', () => {
    const added = more('n30', 20);
    const nodes = [...base.nodes, ...added.nodes];
    const edges = [...base.edges, ...added.edges];
    const opened = layoutKeeping(nodes, edges, shown).positions;
    const closed = layoutKeeping(base.nodes, base.edges, new Map([...opened].filter(([id]) => shown.has(id)))).positions;

    expect(Object.fromEntries(layoutKeeping(nodes, edges, closed, opened).positions)).toEqual(Object.fromEntries(opened));
  });

  it('adds thousands of items around one class quickly', () => {
    const hub = tree(1000, i => (i % 5) + 1);
    const at = layoutAll(hub.nodes, hub.edges).positions;
    const added = more('n3', 2500);
    const started = performance.now();
    const next = layoutKeeping([...hub.nodes, ...added.nodes], [...hub.edges, ...added.edges], at);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(next.positions.size).toBe(3500);
    at.forEach((point, id) => expect(next.positions.get(id)).toEqual(point));
  });

  it('starts afresh when almost everything is new', () => {
    const big = tree(2000, i => (i % 5) + 1);
    const next = layoutKeeping(big.nodes, big.edges, new Map([['n0', { x: 900, y: 900 }]]));

    expect(next.positions.get('n0')).toEqual(layoutAll(big.nodes, big.edges).positions.get('n0'));
  });

  it('finds room for a new class that is not linked to anything', () => {
    const next = layoutKeeping([...base.nodes, cls('x'), cls('y')], base.edges, shown);

    expect(closest([...next.positions.values()])).toBeGreaterThan(NODE_ROOM);
  });
});
