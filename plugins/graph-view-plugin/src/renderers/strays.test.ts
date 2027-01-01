import { describe, expect, it } from 'vitest';
import { withoutStrays } from './drawingFrame';

const cluster = Array.from({ length: 100 }, (_, i) => ({ x: -11000 + (i % 10) * 100, y: Math.floor(i / 10) * 100 }));

describe('framing a drawing with a circle flung far away', () => {
  it('leaves the far one out and keeps the rest', () => {
    const kept = withoutStrays([...cluster, { x: 38714, y: -29466 }]);
    expect(kept).toHaveLength(100);
  });

  it('keeps every circle of a small drawing', () => {
    expect(withoutStrays([{ x: 0, y: 0 }, { x: 90000, y: 0 }])).toHaveLength(2);
  });
});
