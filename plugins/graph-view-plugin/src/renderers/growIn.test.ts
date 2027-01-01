import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Graph from 'graphology';
import { CLICK_MS, growIn, MAX_ANIMATED, OPENING_MS, SLIDE_MS } from './growIn';
import type { Placement } from './steadyLayout';

const placement = (): Placement => ({
  positions: new Map([['a', { x: 0, y: 0 }], ['b', { x: 100, y: 0 }], ['c', { x: 200, y: 0 }]]),
  anchors: new Map([['b', 'a'], ['c', 'b']]),
  depths: new Map([['a', 0], ['b', 1], ['c', 2]])
});

const graphOf = (p: Placement) => {
  const graph = new Graph();
  p.positions.forEach((at, id) => graph.addNode(id, { ...at, size: 10 }));
  return graph;
};

describe('growIn', () => {
  let now = 0;
  const run = (ms: number) => {
    const until = now + ms;
    while (now < until) {
      now += 16;
      vi.advanceTimersByTime(16);
    }
  };

  beforeEach(() => {
    now = 0;
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(now), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('grows level by level out of the parent and ends exactly in place', () => {
    const p = placement();
    const graph = graphOf(p);
    growIn(graph, p, new Set());
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 100, size: 0 });
    run(OPENING_MS / 2);
    expect(graph.getNodeAttribute('a', 'size')).toBe(10);
    expect(graph.getNodeAttribute('b', 'size')).toBeGreaterThan(graph.getNodeAttribute('c', 'size'));
    run(OPENING_MS);
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 200, y: 0, size: 10 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('moves only the new classes after a click', () => {
    const p = placement();
    const graph = graphOf(p);
    growIn(graph, p, new Set(['a', 'b']));
    run(100);
    expect(graph.getNodeAttributes('b')).toMatchObject({ x: 100, size: 10 });
    expect(graph.getNodeAttribute('c', 'x')).toBeGreaterThan(100);
    expect(graph.getNodeAttribute('c', 'x')).toBeLessThan(200);
    run(CLICK_MS);
    expect(graph.getNodeAttribute('c', 'x')).toBe(200);
  });

  it('lets classes that were already there slide to their new place in full size', () => {
    const p = placement();
    const graph = graphOf(p);
    growIn(graph, p, new Set(), () => {}, 0, new Map([['a', { x: 0, y: 50 }], ['b', { x: 60, y: 0 }]]));
    expect(graph.getNodeAttributes('a')).toMatchObject({ x: 0, y: 50, size: 10 });
    expect(graph.getNodeAttributes('b')).toMatchObject({ x: 60, y: 0, size: 10 });
    expect(graph.getNodeAttribute('c', 'size')).toBe(0);
    run(SLIDE_MS / 3);
    expect(graph.getNodeAttribute('b', 'x')).toBeGreaterThan(60);
    expect(graph.getNodeAttribute('b', 'x')).toBeLessThan(100);
    expect(graph.getNodeAttribute('b', 'size')).toBe(10);
    run(SLIDE_MS);
    expect(['a', 'b', 'c'].map(id => graph.getNodeAttributes(id))).toMatchObject([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0, size: 10 }]);
  });

  it('slides without new classes too', () => {
    const p = placement();
    const graph = graphOf(p);
    growIn(graph, p, new Set(), () => {}, 0, new Map([...p.positions].map(([id, { x, y }]) => [id, { x: x + 30, y }])));
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 230, size: 10 });
    run(SLIDE_MS + 50);
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 200, size: 10 });
  });

  it('can be skipped at once and reports the end only once', () => {
    const p = placement();
    const graph = graphOf(p);
    const onEnd = vi.fn();
    const growth = growIn(graph, p, new Set(), onEnd)!;
    run(50);
    growth.finish();
    growth.finish();
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 200, size: 10 });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('carries on from where it was when the graph is rebuilt halfway', () => {
    const p = placement();
    const first = growIn(graphOf(p), p, new Set())!;
    run(OPENING_MS / 2);
    const reached = first.elapsed();
    first.finish();
    const graph = graphOf(p);
    growIn(graph, p, first.kept, () => {}, reached);

    expect(reached).toBeGreaterThan(OPENING_MS / 3);
    expect(graph.getNodeAttribute('b', 'size')).toBeGreaterThan(0);
    run(OPENING_MS * 0.7);
    expect(graph.getNodeAttributes('c')).toMatchObject({ x: 200, size: 10 });
  });

  it('waits instead of skipping ahead when the browser stalls', () => {
    const p = placement();
    const graph = graphOf(p);
    growIn(graph, p, new Set());
    run(100);
    now += 3000;
    run(16);
    expect(graph.getNodeAttribute('c', 'x')).toBeLessThan(200);
    run(OPENING_MS);
    expect(graph.getNodeAttribute('c', 'x')).toBe(200);
  });

  it('does nothing when no class is new or there are too many', () => {
    const p = placement();
    expect(growIn(graphOf(p), p, new Set(['a', 'b', 'c']))).toBeNull();
    const graph = graphOf(p);
    for (let i = 0; i < MAX_ANIMATED; i++) graph.addNode(`n${i}`, { x: i, y: 0, size: 1 });
    expect(growIn(graph, p, new Set())).toBeNull();
  });
});
