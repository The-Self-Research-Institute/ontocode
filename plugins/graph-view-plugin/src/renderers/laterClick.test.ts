import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { laterClick } from './laterClick';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('what a click on a circle does', () => {
  it('waits long enough for a second click before reacting', () => {
    const run = vi.fn();
    laterClick().single(run);
    vi.advanceTimersByTime(299);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledOnce();
  });

  it('reacts only once when another click or a double-click follows', () => {
    const first = vi.fn(), second = vi.fn(), clicks = laterClick();
    clicks.single(first);
    clicks.single(second);
    clicks.cancel();
    vi.runAllTimers();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });
});
