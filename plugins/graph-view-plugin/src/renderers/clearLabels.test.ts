import { describe, expect, it } from 'vitest';
import { clearSpots, type Box } from './clearLabels';

const cards: Box[] = [
  { x: 0, y: 0, w: 168, h: 36 },
  { x: 220, y: 0, w: 168, h: 36 }
];

const overlaps = (a: Box, b: Box) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

const placed = (labels: Box[], around: Box[] = cards) =>
  clearSpots(around, labels).map((spot, i) => ({ ...labels[i], ...spot }));

const expectReadable = (boxes: Box[], around: Box[] = cards) => {
  boxes.forEach((box, i) => {
    around.forEach(card => expect(overlaps(box, card)).toBe(false));
    boxes.slice(i + 1).forEach(other => expect(overlaps(box, other)).toBe(false));
  });
};

describe('clearSpots', () => {
  it('leaves a label that is already clear where it was', () => {
    expect(clearSpots(cards, [{ x: 110, y: 120, w: 70, h: 18 }])).toEqual([{ x: 110, y: 120 }]);
  });

  it('moves parallel labels out of the narrow gap between two cards', () => {
    const labels = [130, 190, 420].map(w => ({ x: 110, y: 10, w, h: 18 }));
    expectReadable(placed(labels));
  });

  it('slides a label along its edge before stacking it above', () => {
    const [spot] = clearSpots([{ x: 0, y: 0, w: 168, h: 36 }], [{ x: 0, y: 0, w: 60, h: 18, along: { x: 1000, y: 0 } }]);
    expect(spot).toEqual({ x: -150, y: 0 });
  });

  it('keeps fifty parallel labels apart', () => {
    const labels = Array.from({ length: 50 }, () => ({ x: 110, y: 0, w: 150, h: 18 }));
    expectReadable(placed(labels));
  });

  it('leaves a label in place when there is no room left', () => {
    expect(clearSpots([{ x: 0, y: 0, w: 100, h: 5000 }], [{ x: 0, y: 0, w: 60, h: 18 }])).toEqual([{ x: 0, y: 0 }]);
  });
});
