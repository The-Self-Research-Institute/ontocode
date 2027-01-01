import { describe, expect, it } from 'vitest';
import { gapFor } from '../renderers/vowlCircles';

describe('spacing between circles', () => {
  it('opens wide gaps only when asked and there are many circles', () => {
    expect(gapFor(300, 'spread')).toBeGreaterThan(gapFor(300, 'fit'));
    expect(gapFor(10, 'spread')).toBe(gapFor(10, 'fit'));
  });
});
