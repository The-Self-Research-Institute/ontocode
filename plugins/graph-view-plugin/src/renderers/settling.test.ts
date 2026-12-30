import { afterEach, describe, expect, it, vi } from 'vitest';
import { whileSettling } from './foldBadge';

afterEach(() => vi.useRealTimers());

describe('keeping an opened family on screen while it spreads out', () => {
  it('fits it again as it settles', () => {
    vi.useFakeTimers();
    const fit = vi.fn();
    whileSettling(new EventTarget(), fit);
    vi.advanceTimersByTime(10000);
    expect(fit).toHaveBeenCalledTimes(3);
  });

  it('stops as soon as the person moves the picture', () => {
    vi.useFakeTimers();
    const fit = vi.fn();
    const area = new EventTarget();
    whileSettling(area, fit);
    vi.advanceTimersByTime(2000);
    area.dispatchEvent(new Event('wheel'));
    vi.advanceTimersByTime(10000);
    expect(fit).toHaveBeenCalledTimes(1);
  });
});
