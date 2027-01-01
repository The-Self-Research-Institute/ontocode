import { describe, expect, it } from 'vitest';
import { nextSide, type Side } from './useCardSide';

const card = { width: 280, height: 110 };
const panel = { width: 360, height: 457 };
const from = (now: Side, x: number, y: number, stage = panel) => nextSide(now, { x, y }, 20, card, stage);

describe('where the class card goes', () => {
  it('moves away when it would cover its own class', () => {
    expect(from('bottom', 132, 397)).toBe('top');
    expect(from('bottom', 20, 440)).toBe('top');
    expect(from('bottom', 300, 400)).toBe('top');
    expect(from('top', 132, 150)).toBe('bottom');
  });

  it('stays where it is for every other class', () => {
    for (const [x, y] of [[132, 280], [330, 440], [330, 150]]) {
      expect(from('bottom', x, y)).toBe('bottom');
      expect(from('top', x, y)).toBe('top');
    }
    expect(from('bottom', 422, 560, { width: 940, height: 620 })).toBe('bottom');
    expect(from('top', 132, 397)).toBe('top');
    expect(from('bottom', 132, 150)).toBe('bottom');
  });

  it('stays where it is when the class is not on the screen', () => {
    expect(from('bottom', -60, 440)).toBe('bottom');
    expect(from('bottom', 100, 700)).toBe('bottom');
  });

  it('starts below what already stands at the top, and stays down when that leaves no room', () => {
    const below = (now: Side, x: number, y: number, top: number) => nextSide(now, { x, y }, 20, card, panel, top);
    expect(below('top', 132, 200, 90)).toBe('bottom');
    expect(below('top', 132, 200, 240)).toBe('top');
    expect(below('top', 132, 300, 240)).toBe('bottom');
    expect(below('bottom', 132, 397, 240)).toBe('top');
    expect(below('bottom', 132, 397, 360)).toBe('bottom');
    expect(below('top', 132, 397, 360)).toBe('bottom');
  });

  it('does not jump back and forth when a very low screen has no free side', () => {
    const low = { width: 360, height: 230 };
    expect(from('bottom', 132, 150, low)).toBe('bottom');
    expect(from('top', 132, 150, low)).toBe('top');
  });
});
