import { describe, expect, it } from 'vitest';
import type { OntologyEdge, OntologyNode } from '../types';
import { nearby } from './localGraphLayout';
import { startAround } from './localGraphStart';

const edge = (from: string, to: string): OntologyEdge => ({ id: from + to, from, to, type: 'subClassOf', label: '' }) as OntologyEdge;
const graph = (depth: number): ReturnType<typeof nearby> => nearby(
  ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, label: id, type: 'class' }) as OntologyNode),
  [edge('a', 'b'), edge('c', 'a'), edge('a', 'd'), edge('e', 'a'), edge('f', 'b')], 'a', depth);

describe('where the circles of the local graph start', () => {
  it('puts the chosen entity in the middle with its neighbours on all sides', () => {
    const { nodes, links } = graph(1);
    startAround(nodes, links, 'a', 300, 200);
    const [focus, ...others] = nodes;

    expect([focus.x, focus.y]).toEqual([300, 200]);
    const sides = others.map(node => [Math.sign((node.x ?? 0) - 300), Math.sign((node.y ?? 0) - 200)].join());
    const middle = others.reduce((sum, node) => sum + (node.x ?? 0), 0) / others.length;
    expect(new Set(others.map(node => Math.round(Math.hypot((node.x ?? 0) - 300, (node.y ?? 0) - 200))))).toEqual(new Set([110]));
    expect(middle).toBeCloseTo(300);
    expect(new Set(sides).size).toBe(4);
  });

  it('places an entity two steps away behind the one it is linked to', () => {
    const { nodes, links } = graph(2);
    startAround(nodes, links, 'a', 0, 0);
    const [b, f] = ['b', 'f'].map(id => nodes.find(node => node.id === id));

    expect(f?.x).toBeCloseTo((b?.x ?? 0) * 2);
    expect(f?.y).toBeCloseTo((b?.y ?? 0) * 2);
  });

  it('keeps the arrangement when the panel changes size', () => {
    const { nodes, links } = graph(1);
    startAround(nodes, links, 'a', 0, 0);
    const before = nodes.map(node => [(node.x ?? 0) + 50, (node.y ?? 0) + 20]);
    startAround(nodes, links, 'a', 50, 20);

    expect(nodes.map(node => [node.x, node.y])).toEqual(before);
  });
});
