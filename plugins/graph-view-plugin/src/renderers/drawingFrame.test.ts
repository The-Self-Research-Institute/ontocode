import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { branchOf, frameFor, frameWhile, LEAST_SCALE, READABLE_SCALE, transformAround } from './drawingFrame';

const edge = (from: string, to: string, type = 'subClassOf') => ({ id: `${from}-${to}-${type}`, from, to, type }) as any;
const EDGES = [edge('kind a', 'chosen'), edge('kind b', 'chosen'), edge('chosen', 'group'), edge('other', 'group'), edge('chosen', 'far', 'disjointWith')];

describe('what a drawing shows around one class', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is the class with its kinds, and its groups when the drawing opens', () => {
    expect([...branchOf(frameFor('chosen', false), EDGES)]).toEqual(['chosen', 'kind a', 'kind b']);
    expect([...branchOf(frameFor('chosen', true), EDGES)]).toEqual(['chosen', 'kind a', 'kind b', 'group']);
  });

  it('is kept while the class is loading and a moment longer', async () => {
    let loaded = () => {};
    const frame = frameWhile('chosen', new Promise<void>(resolve => { loaded = resolve; }));
    expect(frame.until).toBe(Infinity);
    loaded();
    await vi.advanceTimersByTimeAsync(0);
    expect(frame.until).toBeGreaterThan(Date.now() + 1000);
    expect(frame.until).toBeLessThan(Date.now() + 5000);
  });

  it('is shown whole when it fits', () => {
    const { x, y, k } = transformAround([{ x: 0, y: 0 }, { x: 300, y: 200 }], { x: 0, y: 0 }, 1200, 800, 1.2, LEAST_SCALE);
    expect(k).toBe(1.2);
    expect([x + k * 150, y + k * 100]).toEqual([600, 400]);
  });

  it('stays readable around the class when it does not fit, with the group above in the window', () => {
    const chosen = { x: 4000, y: 260 };
    const kinds = Array.from({ length: 60 }, (_, i) => ({ x: i * 200, y: 520 }));
    const { x, y, k } = transformAround([{ x: 4000, y: 0 }, chosen, ...kinds], chosen, 1000, 660, 1, READABLE_SCALE);
    expect(k).toBe(READABLE_SCALE);
    expect(x + k * chosen.x).toBe(500);
    expect(y).toBeGreaterThan(20);
    expect(y + k * chosen.y).toBeLessThanOrEqual(330);
    expect(y + k * 520).toBeLessThan(660);
  });

  it('keeps the class in the middle when its groups are too far above', () => {
    const chosen = { x: 0, y: 5000 };
    const { y, k } = transformAround([{ x: 0, y: 0 }, chosen, { x: 9000, y: 5260 }], chosen, 1000, 600, 1, READABLE_SCALE);
    expect(y + k * chosen.y).toBe(300);
  });
});
