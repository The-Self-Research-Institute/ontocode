import { describe, expect, it, vi } from 'vitest';
import { dragHeat } from './dragHeat';

const simulation = () => {
  const restart = vi.fn();
  let target = 0;
  const sim = {
    restart,
    alphaTarget(value?: number): any {
      if (value === undefined) return target;
      target = value;
      return sim;
    }
  };
  return sim;
};

describe('when pressing a circle restarts the layout', () => {
  it('leaves the picture still for a click or a double-click', () => {
    const sim = simulation();
    const heat = dragHeat(sim);
    for (let click = 0; click < 2; click++) {
      heat.press({ x: 10, y: 10 });
      expect(heat.move({ x: 11, y: 11 }, 1)).toBe(false);
      heat.release();
    }
    expect(sim.restart).not.toHaveBeenCalled();
    expect(sim.alphaTarget()).toBe(0);
  });

  it('restarts it once the circle is really dragged, and lets it cool on release', () => {
    const sim = simulation();
    const heat = dragHeat(sim);
    heat.press({ x: 0, y: 0 });
    expect(heat.move({ x: 8, y: 0 }, 1)).toBe(true);
    heat.move({ x: 9, y: 0 }, 1);
    expect(sim.restart).toHaveBeenCalledOnce();
    expect(sim.alphaTarget()).toBe(0.3);
    heat.release();
    expect(sim.alphaTarget()).toBe(0);
  });

  it('measures the movement on the screen, not in the zoomed drawing', () => {
    const heat = dragHeat(simulation());
    heat.press({ x: 0, y: 0 });
    expect(heat.move({ x: 8, y: 0 }, 0.3)).toBe(false);
    expect(heat.move({ x: 20, y: 0 }, 0.3)).toBe(true);
  });
});
