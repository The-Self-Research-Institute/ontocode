import { describe, expect, it } from 'vitest';
import { fitInCircle } from './nameLines';

const label = (radius: number | null, box: { x: number; y: number; width: number; height: number }) => {
  const set: Record<string, string> = {};
  const circle = radius === null ? null : { getAttribute: () => String(radius) };
  const text = {
    parentElement: { querySelector: () => circle },
    getBBox: () => box,
    setAttribute: (name: string, value: string) => { set[name] = value; }
  } as unknown as SVGTextElement;
  fitInCircle(text);
  return set;
};

describe('a name inside a circle', () => {
  it('is left alone when its corners are inside, and says how much it may grow', () => {
    const set = label(30, { x: -18, y: -12, width: 36, height: 24 });
    expect(set.transform).toBeUndefined();
    expect(set['data-room']).toBe('1.387');
  });

  it('shrinks until its furthest corner touches the edge', () => {
    expect(label(10, { x: -16, y: -12, width: 32, height: 24 }).transform).toBe('scale(0.500)');
  });

  it('counts the side that reaches further when the name is off centre', () => {
    expect(label(10, { x: -4, y: -16, width: 16, height: 20 }).transform).toBe('scale(0.500)');
  });

  it('does nothing for a shape that is not a circle', () => {
    expect(label(null, { x: -50, y: -5, width: 100, height: 10 })).toEqual({});
  });
});
