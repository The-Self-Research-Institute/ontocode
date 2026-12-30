import { describe, expect, it } from 'vitest';
import { separateCircles, vowlClassSize, type Circle } from './vowlCircles';

const tightest = (circles: Circle[], r: number) => {
  let least = Infinity;
  circles.forEach((a, i) => circles.slice(i + 1).forEach(b => {
    least = Math.min(least, Math.hypot(a.x! - b.x!, a.y! - b.y!) - 2 * r);
  }));
  return least;
};

describe('VOWL circles', () => {
  it('makes a busy class bigger than a leaf, up to a limit', () => {
    expect(vowlClassSize(0, 16)).toBeLessThan(vowlClassSize(5, 16));
    expect(vowlClassSize(20, 16)).toBe(vowlClassSize(500, 16));
  });

  it('leaves a gap between circles that started on top of each other', () => {
    const circles = Array.from({ length: 150 }, (_, i) => ({ x: (i % 10) * 3, y: Math.floor(i / 10) * 3 }));
    separateCircles(circles, () => 40);
    expect(tightest(circles, 40)).toBeGreaterThan(8);
  });

  it('moves the free circle and keeps the pinned one where it is', () => {
    const pinned = { x: 0, y: 0, fx: 0, fy: 0 };
    const free = { x: 10, y: 0 };
    separateCircles<Circle>([pinned, free], () => 20);
    expect(pinned).toEqual({ x: 0, y: 0, fx: 0, fy: 0 });
    expect(free.x).toBeCloseTo(52);
  });

  it('separates two pinned circles by moving their pins too', () => {
    const circles = [{ x: 0, y: 0, fx: 0, fy: 0 }, { x: 0, y: 0, fx: 0, fy: 0 }];
    separateCircles(circles, () => 20);
    expect(tightest(circles, 20)).toBeGreaterThan(8);
    expect(circles[0].fx).toBe(circles[0].x);
  });
});
