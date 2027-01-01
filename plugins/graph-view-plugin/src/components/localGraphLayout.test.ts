import { describe, expect, it } from 'vitest';
import type { OntologyEdge, OntologyNode } from '../types';
import { edgePoint, fitTransform, nearby, placeNames, placeWords, showsWord, toLinks, wordPoint } from './localGraphLayout';
import type { SimNode } from './localGraphLayout';

const edge = (id: string, from: string, to: string, type = 'subClassOf', name?: string): OntologyEdge =>
  ({ id, from, to, type, label: type, name }) as OntologyEdge;
const node = (id: string): OntologyNode => ({ id, label: id, type: 'class' }) as OntologyNode;
const at = (id: string, x: number, y: number): SimNode => ({ id, label: id, type: 'class', depthFromFocus: 0, degree: 1, x, y });

describe('local graph layout', () => {
  it('writes the kind of link in plain words and keeps a property name', () => {
    const links = toLinks([edge('1', 'a', 'b'), edge('2', 'b', 'c', 'disjointWith'), edge('3', 'a', 'c', 'relation', 'has owner')]);

    expect(links.map(l => l.word)).toEqual(['kind of', 'cannot overlap', 'has owner']);
  });

  it('keeps a confirmed conflict visible without treating every disjoint pair as a problem', () => {
    const [clash, valid, unrelated] = toLinks([
      { ...edge('1', 'a', 'b', 'disjointWith'), conflict: true },
      edge('2', 'b', 'c', 'disjointWith'),
      { ...edge('3', 'a', 'c'), conflict: true },
    ]);
    expect([clash.conflict, valid.conflict, unrelated.conflict]).toEqual([true, false, false]);
    expect(showsWord(clash, 30, 'd')).toBe(true);
    expect(showsWord(valid, 30, 'd')).toBe(false);
  });

  it('draws the same link once', () => {
    expect(toLinks([edge('1', 'a', 'b'), edge('2', 'a', 'b'), edge('3', 'b', 'a')])).toHaveLength(2);
  });

  it('keeps only the entities within the chosen number of steps', () => {
    const nodes = ['a', 'b', 'c', 'd'].map(node);
    const edges = [edge('1', 'a', 'b'), edge('2', 'b', 'c'), edge('3', 'c', 'd')];

    expect(nearby(nodes, edges, 'a', 1).nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(nearby(nodes, edges, 'a', 2).nodes.map(n => n.id)).toEqual(['a', 'b', 'c']);
    expect(nearby(nodes, edges, 'missing', 2).nodes).toEqual([]);
    expect(nearby(nodes, edges, null, 2).nodes).toEqual([]);
  });

  it('shows only the words around the chosen entity when there are many links', () => {
    const [near, far] = toLinks([edge('1', 'a', 'b'), edge('2', 'c', 'd')]);

    expect(showsWord(far, 2, 'a')).toBe(true);
    expect(showsWord(near, 30, 'a')).toBe(true);
    expect(showsWord(far, 30, 'a')).toBe(false);
  });

  it('ends a link at the edge of the circle', () => {
    const [link] = toLinks([edge('1', 'a', 'b')]);
    link.source = at('a', 0, 0);
    link.target = at('b', 100, 0);

    expect(edgePoint(link, 'source', () => 8)).toEqual([10, 0]);
    expect(edgePoint(link, 'target', () => 8)).toEqual([90, 0]);
  });

  it('moves a word away from a name in the middle of the link', () => {
    const [link] = toLinks([edge('1', 'a', 'b')]);
    const nodes = [at('a', 0, 0), at('b', 0, 200), at('middle', 0, 114)];
    link.source = nodes[0];
    link.target = nodes[1];
    placeWords(nodes, [link], () => 6);

    expect(Math.abs(wordPoint(link)[1] - 100)).toBeGreaterThan(10);
  });

  it('writes a name below its circle when the links come from above', () => {
    const [down, side] = toLinks([edge('1', 'top', 'low'), edge('2', 'top', 'right')]);
    const nodes = [at('top', 0, 0), at('low', 0, 120), at('right', 200, 0)];
    down.source = side.source = nodes[0];
    down.target = nodes[1];
    side.target = nodes[2];
    placeNames(nodes, [down, side], () => 8);

    expect(nodes.map(n => n.nameBelow)).toEqual([false, true, false]);
  });

  it('fits every circle into the window', () => {
    const nodes = [at('a', -500, -300), at('b', 700, 900)];
    const fitted = fitTransform(nodes, 300, 400, () => 8);

    for (const n of nodes) {
      const [x, y] = fitted.apply([n.x ?? 0, n.y ?? 0]);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(300);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(400);
    }
  });
});
