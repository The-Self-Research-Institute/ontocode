import { describe, expect, it } from 'vitest';
import type { OntologyEdge, OntologyNode } from '../types';
import { computeGraphAnalytics, type GraphAnalytics } from './GraphAnalyticsService';

const node = (id: string): OntologyNode => ({ id, label: `name of ${id}`, type: 'class' });
const edge = (from: string, to: string): OntologyEdge => ({ id: `${from}>${to}`, from, to, label: '', type: 'subClassOf' });

const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

const everyPair = ({ communities, communitySizes }: GraphAnalytics, edges: OntologyEdge[]) => {
  const linked = new Set(edges.map(e => [communities.get(e.from)!, communities.get(e.to)!].sort((a, b) => a - b).join('|')));
  const ids = [...communitySizes.keys()].sort((a, b) => communitySizes.get(b)! - communitySizes.get(a)!);
  const pairs: Array<[number, number, number]> = [];
  ids.forEach((a, i) => ids.slice(i + 1).forEach(b => {
    const [sizeA, sizeB] = [communitySizes.get(a)!, communitySizes.get(b)!];
    if (sizeA < 2 || sizeB < 2 || linked.has([a, b].sort((x, y) => x - y).join('|'))) return;
    pairs.push([a, b, sizeA * sizeB]);
  }));
  return pairs.sort((x, y) => y[2] - x[2]).slice(0, 6);
};

describe('computeGraphAnalytics', () => {
  it('names the six widest gaps, exactly as comparing every pair of groups would', () => {
    let withGaps = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const random = seeded(seed);
      const count = 5 + Math.floor(random() * 90);
      const nodes = Array.from({ length: count }, (_, i) => node(`c${i}`));
      const edges = nodes.slice(1).filter(() => random() < 0.8).map((n, i) => edge(n.id, `c${Math.floor(random() * (i + 1))}`));
      const analytics = computeGraphAnalytics(nodes, edges);
      expect(analytics.gaps.map(gap => [gap.clusterA, gap.clusterB, gap.bridgeScore])).toEqual(everyPair(analytics, edges));
      if (analytics.gaps.length === 6) withGaps++;
    }
    expect(withGaps).toBeGreaterThan(50);
  });

  it('names the busiest class of each group in a gap', () => {
    const star = (hub: string) => [1, 2, 3].map(i => edge(`${hub}${i}`, hub));
    const edges = [...star('a'), ...star('b')];
    const nodes = [...new Set(edges.flatMap(e => [e.from, e.to]))].map(node);
    const [gap] = computeGraphAnalytics(nodes, edges).gaps;
    expect([gap.labelA, gap.labelB].sort()).toEqual(['name of a', 'name of b']);
    expect(gap.suggestion).toBe(`Connect "${gap.labelA}" and "${gap.labelB}" — disconnected topic clusters`);
  });

  it('answers quickly when thousands of small groups are not linked to each other', () => {
    const nodes: OntologyNode[] = [];
    const edges: OntologyEdge[] = [];
    for (let i = 0; i < 5000; i++) {
      nodes.push(node(`a${i}`), node(`b${i}`), node(`c${i}`));
      edges.push(edge(`b${i}`, `a${i}`), edge(`c${i}`, `a${i}`));
    }
    const started = performance.now();
    const { gaps, communitySizes } = computeGraphAnalytics(nodes, edges);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(communitySizes.size).toBe(5000);
    expect(gaps).toHaveLength(6);
  });

  it('answers for an empty graph', () => {
    const empty = computeGraphAnalytics([], []);
    expect([empty.gaps, empty.topConcepts, empty.communities.size, empty.betweenness.size]).toEqual([[], [], 0, 0]);
  });
});
