import { describe, expect, it } from 'vitest';
import { planMap } from './overviewPaint';

const points = [{ x: 0, y: 0 }, { x: 1000, y: 500 }];
const around = (x: number, y: number, half: number) => ({ minX: x - half, maxX: x + half, minY: y - half, maxY: y + half });

describe('overview map', () => {
  it('stays away when everything is already on the screen, when there is nothing, and on a narrow screen', () => {
    expect(planMap(points, around(500, 250, 600), 1280, 'down')).toBeNull();
    expect(planMap([], around(0, 0, 10), 1280, 'down')).toBeNull();
    expect(planMap(points, around(0, 0, 10), 500, 'down')).toBeNull();
  });

  it('keeps top at the top for drawings that count downwards and for those that count upwards', () => {
    const down = planMap(points, around(0, 0, 100), 1280, 'down')!;
    const up = planMap(points, around(0, 0, 100), 1280, 'up')!;
    expect(down.dots[0].y).toBeLessThan(down.dots[1].y);
    expect(up.dots[0].y).toBeGreaterThan(up.dots[1].y);
    expect(down.view.top).toBeLessThan(up.view.top);
  });

  it.each(['up', 'down'] as const)('a click on a dot leads back to its class (%s)', yAxis => {
    const plan = planMap(points, around(0, 0, 100), 1280, yAxis)!;
    points.forEach((point, i) => {
      const back = plan.toGraph(plan.dots[i].x, plan.dots[i].y);
      expect(back.x).toBeCloseTo(point.x);
      expect(back.y).toBeCloseTo(point.y);
    });
  });

  it('keeps the frame visible and inside the map, however small or far away the view is', () => {
    for (const seen of [around(500, 250, 0.01), around(-90000, 90000, 10), around(90000, -90000, 10), around(1000, 500, 300)]) {
      const { view } = planMap(points, seen, 1280, 'down')!;
      expect(view.width).toBeGreaterThanOrEqual(6);
      expect(view.height).toBeGreaterThanOrEqual(6);
      expect(view.left).toBeGreaterThanOrEqual(1);
      expect(view.top).toBeGreaterThanOrEqual(1);
      expect(view.left + view.width).toBeLessThanOrEqual(149);
      expect(view.top + view.height).toBeLessThanOrEqual(103);
    }
  });

  it('draws a graph with one row of classes', () => {
    const row = planMap([{ x: 0, y: 5 }, { x: 900, y: 5 }], around(0, 0, 50), 1280, 'down')!;
    expect(row.dots.every(dot => dot.y === 52)).toBe(true);
  });
});
