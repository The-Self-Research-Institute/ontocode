import type { Point } from './steadyLayout';

export interface Frame { x: number; y: number; size: number }
export interface CameraState { x: number; y: number; ratio: number; angle: number }
export interface Box { minX: number; maxX: number; minY: number; maxY: number }

export const STEADY_FRAME: Frame = { x: -500, y: -500, size: 1000 };
export const STAGE_PADDING = 30;

export function boxOf(points: Iterable<Point>): Box | null {
  let box: Box | null = null;
  for (const { x, y } of points) {
    if (!box) box = { minX: x, maxX: x, minY: y, maxY: y };
    else {
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box;
}

export function frameAround(points: Iterable<Point>): Frame {
  const box = boxOf(points);
  if (!box) return STEADY_FRAME;
  const size = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  if (!(size > 0)) return { x: box.minX - 0.5, y: box.minY - 0.5, size: 1 };
  return { x: (box.minX + box.maxX - size) / 2, y: (box.minY + box.maxY - size) / 2, size };
}

export const unitOf = (frame: Frame): number => frame.size / STEADY_FRAME.size;

export const toCamera = (frame: Frame, point: Point): Point => ({
  x: (point.x - frame.x) / frame.size,
  y: (point.y - frame.y) / frame.size
});

const stage = (width: number, height: number) => Math.max(1, Math.min(width, height) - 2 * STAGE_PADDING);

export const readableRatio = (width: number, height: number): number => stage(width, height) / STEADY_FRAME.size;

export function fittingRatio(frame: Frame, box: Box, width: number, height: number): number {
  const across = ((box.maxX - box.minX) / frame.size) * (stage(width, height) / Math.max(1, width - 140));
  const down = ((box.maxY - box.minY) / frame.size) * (stage(width, height) / Math.max(1, height - 110));
  return Math.max(readableRatio(width, height), across, down);
}

export interface Size { width: number; height: number }

export function pinnedCamera(camera: CameraState, before: Size, after: Size): CameraState {
  const old = stage(before.width, before.height);
  const perPixel = camera.ratio / old;
  return {
    ...camera,
    x: camera.x + ((after.width - before.width) / 2) * perPixel,
    y: camera.y - ((after.height - before.height) / 2) * perPixel,
    ratio: (camera.ratio * stage(after.width, after.height)) / old
  };
}

const EDGE = { left: 50, right: 90, top: 70, bottom: 60 };

export const isInView = (at: Point, { width, height }: Size): boolean =>
  at.x >= EDGE.left && at.x <= width - EDGE.right && at.y >= EDGE.top && at.y <= height - EDGE.bottom;

export function nudge(at: Point, { width, height }: Size): Point {
  const near = at.x > -width && at.x < 2 * width && at.y > -height && at.y < 2 * height;
  if (!near) return { x: width / 2, y: height / 2 };
  return {
    x: Math.max(EDGE.left, Math.min(width - EDGE.right, at.x)),
    y: Math.max(EDGE.top, Math.min(height - EDGE.bottom, at.y))
  };
}

export function openingCamera(frame: Frame, points: Iterable<Point>, width: number, height: number): CameraState {
  const ratio = readableRatio(width, height);
  const box = boxOf(points);
  const fits = box && fittingRatio(frame, box, width, height) <= ratio;
  const middle = fits ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 } : { x: 0, y: 0 };
  return { ...toCamera(frame, middle), ratio, angle: 0 };
}

export function fittingCamera(frame: Frame, points: Iterable<Point>, width: number, height: number): CameraState | null {
  const box = boxOf(points);
  if (!box) return null;
  return {
    ...toCamera(frame, { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }),
    ratio: fittingRatio(frame, box, width, height),
    angle: 0
  };
}
