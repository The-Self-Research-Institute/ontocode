import { describe, expect, it } from 'vitest';
import { foldLabel } from './foldBadge';

describe('the family badge on a circle', () => {
  it('says how many are still hidden', () => {
    expect(foldLabel(108, 0, false)).toBe('+108');
    expect(foldLabel(108, 20, true)).toBe('+88');
  });

  it('offers to close a family that is fully open', () => {
    expect(foldLabel(44, 44, true)).toBe('−');
  });

  it('is left off when everything under it is already drawn', () => {
    expect(foldLabel(44, 44, false)).toBeNull();
    expect(foldLabel(0, 0, false)).toBeNull();
  });
});
