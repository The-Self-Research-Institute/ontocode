import { describe, expect, it } from 'vitest';
import {
  fittingCamera, frameAround, fromStage, isInView, isOnScreen, nudge, openingCamera, pinnedCamera, ratioAround, reachOf, readableRatio, STEADY_FRAME, toCamera, toStage, widened,
  zoomedAround
} from './networkFrame';

describe('networkFrame', () => {
  it('opens a large graph at a readable size in the middle, not shrunk to fit', () => {
    const wide = Array.from({ length: 181 }, (_, i) => ({ x: -9000 + i * 100, y: -4000 + i * (8000 / 180) }));
    expect(openingCamera(STEADY_FRAME, wide, 1280, 700)).toEqual({ x: 0.5, y: 0.5, ratio: readableRatio(1280, 700), angle: 0 });
  });

  it('opens at the nearest classes when the middle holds little more than the root', () => {
    const ring = Array.from({ length: 2000 }, (_, i) => ({ x: 5000 * Math.sin(i * Math.PI / 1000), y: -4000 * Math.cos(i * Math.PI / 1000) }));
    const camera = openingCamera(STEADY_FRAME, [{ x: 0, y: 0 }, ...ring], 1280, 700);
    expect(camera.ratio).toBe(readableRatio(1280, 700));
    const middle = { x: camera.x * 1000 - 500, y: camera.y * 1000 - 500 };
    const inView = ring.filter(at => Math.abs(at.x - middle.x) <= 640 && Math.abs(at.y - middle.y) <= 350);
    expect(inView.length).toBeGreaterThan(50);
  });

  it('zooms around the chosen class, which stays where it is on the screen', () => {
    const camera = { x: 0.5, y: 0.5, ratio: 1, angle: 0 };
    const chosen = { x: 0.8, y: 0.3 };
    const onScreen = ({ x, y, ratio }: typeof camera) => ({ x: (chosen.x - x) / ratio, y: (chosen.y - y) / ratio });
    const closer = zoomedAround(zoomedAround(camera, chosen, 0.5), chosen, 0.1);

    expect(closer.ratio).toBe(0.1);
    expect(onScreen(closer).x).toBeCloseTo(onScreen(camera).x);
    expect(onScreen(closer).y).toBeCloseTo(onScreen(camera).y);
    expect(zoomedAround(camera, camera, 0.5)).toEqual({ ...camera, ratio: 0.5 });
  });

  it('keeps a chosen class out from under the overview map', () => {
    const stage = { width: 940, height: 620 };
    const behind = { x: 804, y: 480 };
    expect(isInView(behind, stage)).toBe(false);
    expect(nudge(behind, stage)).toEqual({ x: 804, y: 432 });
    expect(isInView(nudge(behind, stage), stage)).toBe(true);
    expect(isInView({ x: 700, y: 480 }, stage)).toBe(true);
    expect(isInView({ x: 260, y: 480 }, { width: 360, height: 620 })).toBe(true);
    expect(nudge({ x: 5000, y: 480 }, stage)).toEqual({ x: 470, y: 310 });
    expect(nudge({ x: 1200, y: 800 }, stage)).toEqual({ x: 850, y: 432 });
  });

  it('knows what is on the screen at all', () => {
    const stage = { width: 800, height: 600 };
    expect(isOnScreen({ x: 1, y: 599 }, stage)).toBe(true);
    expect(isOnScreen({ x: 801, y: 300 }, stage)).toBe(false);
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

  it('widens the drawing area only when classes lie outside it', () => {
    expect(reachOf(STEADY_FRAME, [])).toBe(1);
    expect(reachOf(STEADY_FRAME, [{ x: 0, y: 0 }])).toBe(1);
    expect(reachOf(STEADY_FRAME, [{ x: -500, y: 500 }])).toBe(1);
    expect(reachOf(STEADY_FRAME, [{ x: 501, y: 0 }])).toBe(2);
    expect(reachOf(STEADY_FRAME, [{ x: 0, y: 0 }, { x: 10, y: -13000 }])).toBe(32);
    expect(widened(STEADY_FRAME, 32)).toEqual({ x: -16000, y: -16000, size: 32000 });
    expect(reachOf({ x: 0, y: 0, size: 1 }, [{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBe(1);
  });

  it('shows every class at the same place however far the drawing area is widened', () => {
    const camera = { x: 0.62, y: 0.41, ratio: 0.7, angle: 0 };
    const onScreen = (state: typeof camera, frame: typeof STEADY_FRAME, point: { x: number; y: number }) => {
      const at = toCamera(frame, point);
      return [((at.x - state.x) * 640) / state.ratio, ((at.y - state.y) * 640) / state.ratio];
    };
    for (const point of [{ x: 0, y: 0 }, { x: 130, y: -470 }, { x: -9000, y: 7000 }]) {
      const usual = onScreen(camera, STEADY_FRAME, point);
      onScreen(toStage(camera, 32), widened(STEADY_FRAME, 32), point).forEach((at, i) => expect(at).toBeCloseTo(usual[i], 6));
    }
    const back = fromStage(toStage(camera, 32), 32);
    expect([back.x, back.y, back.ratio]).toEqual([camera.x, camera.y, camera.ratio].map(value => expect.closeTo(value, 9)));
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

  it('shows a class with its nearest neighbours, also in a narrow window, but never tiny', () => {
    const middle = { x: 100, y: 0 };
    const ring = (distance: number) => Array.from({ length: 12 }, (_, i) => ({ x: 100 + distance * Math.cos(i), y: distance * Math.sin(i) }));
    const [narrow, wide] = [readableRatio(360, 590), readableRatio(1280, 700)];
    expect(ratioAround(STEADY_FRAME, middle, ring(180), 1280, 700)).toBe(wide);
    expect(ratioAround(STEADY_FRAME, middle, ring(180), 360, 590)).toBeGreaterThan(narrow * 1.3);
    expect(ratioAround(STEADY_FRAME, middle, [...ring(60), ...ring(3000)], 360, 590)).toBe(narrow);
    expect(ratioAround(STEADY_FRAME, middle, ring(3000), 360, 590)).toBe(narrow * 2.5);
    expect(ratioAround(STEADY_FRAME, middle, [], 360, 590)).toBe(narrow);
  });

  it('keeps an older saved picture where it was', () => {
    const frame = frameAround([{ x: 10, y: 0 }, { x: 30, y: 10 }]);
    expect(frame).toEqual({ x: 10, y: -5, size: 20 });
    expect(toCamera(frame, { x: 20, y: 5 })).toEqual({ x: 0.5, y: 0.5 });
    expect(frameAround([{ x: 3, y: 3 }]).size).toBe(1);
    expect(frameAround([])).toEqual(STEADY_FRAME);
  });
});
