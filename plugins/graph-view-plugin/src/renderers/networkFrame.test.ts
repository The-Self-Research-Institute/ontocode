import { describe, expect, it } from 'vitest';
import { fittingCamera, frameAround, isInView, nudge, openingCamera, pinnedCamera, readableRatio, STEADY_FRAME, toCamera } from './networkFrame';

describe('networkFrame', () => {
  it('opens a large graph at a readable size in the middle, not shrunk to fit', () => {
    const wide = [{ x: -9000, y: -4000 }, { x: 9000, y: 4000 }];
    expect(openingCamera(STEADY_FRAME, wide, 1280, 700)).toEqual({ x: 0.5, y: 0.5, ratio: readableRatio(1280, 700), angle: 0 });
  });

  it('centres a small graph', () => {
    const camera = openingCamera(STEADY_FRAME, [{ x: 0, y: 0 }, { x: 100, y: 200 }], 1280, 700);
    expect(camera).toMatchObject({ x: 0.55, y: 0.6, ratio: readableRatio(1280, 700) });
  });

  it('fits everything only when asked, and never blows up a tiny graph', () => {
    const camera = fittingCamera(STEADY_FRAME, [{ x: -9000, y: -4000 }, { x: 9000, y: 4000 }], 1280, 700)!;
    const pixelsPerUnit = 640 / 1000 / camera.ratio;
    expect(18000 * pixelsPerUnit).toBeLessThanOrEqual(1140.01);
    expect(8000 * pixelsPerUnit).toBeLessThanOrEqual(590.01);
    expect(fittingCamera(STEADY_FRAME, [{ x: 5, y: 5 }], 1280, 700)!.ratio).toBe(readableRatio(1280, 700));
    expect(fittingCamera(STEADY_FRAME, [], 1280, 700)).toBeNull();
  });

  it('keeps every class at the same place when a side panel narrows the view', () => {
    const before = { width: 1280, height: 700 };
    const after = { width: 940, height: 650 };
    const camera = { x: 0.62, y: 0.41, ratio: 0.7, angle: 0 };
    const pinned = pinnedCamera(camera, before, after);
    const onScreen = (state: typeof camera, size: typeof before) => {
      const scale = (Math.min(size.width, size.height) - 60) / state.ratio;
      return [size.width / 2 + (0.5 - state.x) * scale, size.height / 2 - (0.5 - state.y) * scale];
    };
    onScreen(pinned, after).forEach((at, i) => expect(at).toBeCloseTo(onScreen(camera, before)[i], 6));
  });

  it('moves only as far as needed to uncover a class, and centres one that is far away', () => {
    const size = { width: 940, height: 650 };
    expect(isInView({ x: 400, y: 300 }, size)).toBe(true);
    expect(isInView({ x: 1000, y: 300 }, size)).toBe(false);
    expect(nudge({ x: 1000, y: 300 }, size)).toEqual({ x: 850, y: 300 });
    expect(nudge({ x: 9000, y: 300 }, size)).toEqual({ x: 470, y: 325 });
  });

  it('keeps an older saved picture where it was', () => {
    const frame = frameAround([{ x: 10, y: 0 }, { x: 30, y: 10 }]);
    expect(frame).toEqual({ x: 10, y: -5, size: 20 });
    expect(toCamera(frame, { x: 20, y: 5 })).toEqual({ x: 0.5, y: 0.5 });
    expect(frameAround([{ x: 3, y: 3 }]).size).toBe(1);
    expect(frameAround([])).toEqual(STEADY_FRAME);
  });
});
