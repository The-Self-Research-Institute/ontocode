import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arrangeNames, keepNamesApart, noNames, type NamedDot } from './clearNames';

const dot = (id: string, x: number, y: number, rank = 1): NamedDot => ({ id, x, y, reach: 5, width: 100, rank });
const crowd = (rank: number): NamedDot[] => [[-60, 0], [60, 0], [0, -20], [0, 20], [-120, 0], [120, 0], [0, -40], [0, 40]].map(([x, y], i) => dot(`w${i}`, x, y, rank));

describe('arrangeNames', () => {
  it('leaves names to the right of their dots when they do not touch', () => {
    expect(arrangeNames([dot('a', 0, 0), dot('b', 200, 0), dot('c', 0, 40)])).toEqual(noNames());
  });

  it('moves the less important of two names that overlap to a free side', () => {
    expect(arrangeNames([dot('small', 200, 0, 1), dot('big', 220, 8, 9)])).toEqual({ hidden: new Set(), sides: new Map([['small', 'left']]) });
  });

  it('does not write a name over the dot of another class', () => {
    expect(arrangeNames([dot('a', 200, 0, 9), dot('b', 250, 0, 1)]).sides.get('a')).toBe('left');
  });

  it('keeps names inside the picture', () => {
    expect(arrangeNames([dot('a', 380, 50)], 400).sides.get('a')).toBe('left');
    expect(arrangeNames([dot('a', 20, 50)], 400)).toEqual(noNames());
  });

  it('does not write a name under something that lies over the picture', () => {
    const map = { x: 210, y: -40, width: 150, height: 100 };
    expect(arrangeNames([dot('a', 200, 0)], undefined, undefined, [map]).sides.get('a')).toBe('left');
  });

  it('hides a name only when no side is free', () => {
    const names = arrangeNames([dot('middle', 0, 0, 1), ...crowd(9)]);
    expect(names.hidden).toEqual(new Set(['middle']));
    expect(arrangeNames([dot('middle', 0, 0, 99), ...crowd(9)]).hidden.has('middle')).toBe(false);
  });

  it('leaves a name on the side where it was as long as there is room', () => {
    const before = { hidden: new Set<string>(), sides: new Map([['a', 'below' as const]]) };
    expect(arrangeNames([dot('a', 200, 0)], undefined, before).sides.get('a')).toBe('below');
    expect(arrangeNames([dot('a', 200, 0, 1), dot('b', 200, 20, 9)], undefined, before).sides.get('a')).toBeUndefined();
  });

  it('handles 2,000 names quickly', () => {
    const dots = Array.from({ length: 2000 }, (_, i) => dot(`n${i}`, (i * 37) % 1400, (i * 53) % 800, i % 7));
    const start = performance.now();
    arrangeNames(dots, 1400);
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('keepNamesApart', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const start = (first: (id: string) => boolean = () => false) => {
    const places: Record<string, { x: number; y: number; size: number; label: string }> = {
      big: { x: 0, y: 0, size: 9, label: 'a long class name' }, small: { x: 20, y: 5, size: 3, label: 'another long name' }
    };
    const names = { current: noNames() };
    let listener: () => void = () => undefined;
    const renderer = {
      getNodeDisplayedLabels: () => new Set(Object.keys(places).filter(id => !names.current.hidden.has(id))),
      getNodeDisplayData: (id: string) => places[id],
      framedGraphToViewport: ({ x, y }: { x: number; y: number }) => ({ x, y }),
      scaleSize: (size: number) => size,
      getDimensions: () => ({ width: 120, height: 400 }),
      on: (_: string, run: () => void) => { listener = run; },
      off: vi.fn(),
      refresh: vi.fn(() => listener())
    };
    const stop = keepNamesApart(renderer as any, names, first);
    return { places, names, renderer, stop, drawn: () => listener() };
  };

  it('moves the smaller name once the picture rests, then stops drawing', () => {
    const { names, renderer } = start();
    expect(names.current).toEqual(noNames());
    vi.advanceTimersByTime(5000);
    expect([...names.current.sides.keys()]).toEqual(['small']);
    expect(renderer.refresh).toHaveBeenCalledTimes(1);
  });

  it('looks again when the picture has moved', () => {
    const { places, names, drawn } = start();
    vi.advanceTimersByTime(1000);
    const before = names.current;
    places.big.y = 5;
    places.small.x = 0;
    drawn();
    vi.advanceTimersByTime(1000);
    expect(names.current).not.toEqual(before);
    expect(names.current.sides.has('big')).toBe(false);
  });

  it('puts the class the user is looking at first', () => {
    const { names } = start(id => id === 'small');
    vi.advanceTimersByTime(1000);
    expect([...names.current.sides.keys()]).toEqual(['big']);
  });

  it('does nothing after it was stopped', () => {
    const { names, renderer, stop } = start();
    stop();
    vi.advanceTimersByTime(1000);
    expect(names.current).toEqual(noNames());
    expect(renderer.refresh).not.toHaveBeenCalled();
  });
});
