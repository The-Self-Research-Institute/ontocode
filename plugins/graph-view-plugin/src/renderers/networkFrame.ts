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

export function reachOf(frame: Frame, points: Iterable<Point>): number {
  const box = boxOf(points);
  if (!box) return 1;
  const middle = { x: frame.x + frame.size / 2, y: frame.y + frame.size / 2 };
  const farthest = Math.max(box.maxX - middle.x, middle.x - box.minX, box.maxY - middle.y, middle.y - box.minY);
  return 2 ** Math.max(0, Math.ceil(Math.log2((2 * farthest) / frame.size)));
}

export const widened = (frame: Frame, reach: number): Frame => ({
  x: frame.x - (frame.size * (reach - 1)) / 2,
  y: frame.y - (frame.size * (reach - 1)) / 2,
  size: frame.size * reach
});

export const toStage = (camera: CameraState, reach: number): CameraState => ({
  x: 0.5 + (camera.x - 0.5) / reach,
  y: 0.5 + (camera.y - 0.5) / reach,
  ratio: camera.ratio / reach,
  angle: camera.angle
});

export const fromStage = (camera: CameraState, reach: number): CameraState => toStage(camera, 1 / reach);

export const nameSpacing = (cell: number, density: number, reach: number) => ({ labelGridCellSize: cell / reach, labelDensity: density / (reach * reach) });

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

const ENOUGH_AROUND = 8;
const MOST_WIDENED = 2.5;

export function ratioAround(frame: Frame, middle: Point, others: Point[], width: number, height: number): number {
  const readable = readableRatio(width, height);
  const needed = others
    .map(({ x, y }) => fittingRatio(frame, boxOf([{ x, y }, { x: 2 * middle.x - x, y: 2 * middle.y - y }])!, width, height))
    .sort((a, b) => a - b);
  return Math.min(readable * MOST_WIDENED, needed[Math.min(ENOUGH_AROUND, needed.length) - 1] ?? readable);
}

export const zoomedAround = (camera: CameraState, still: Point, ratio: number): CameraState => ({
  ...camera,
  x: still.x + ((camera.x - still.x) * ratio) / camera.ratio,
  y: still.y + ((camera.y - still.y) * ratio) / camera.ratio,
  ratio
});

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

export const isOnScreen = (at: Point, { width, height }: Size): boolean => at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height;

const EDGE = { left: 50, right: 90, top: 70, bottom: 60 };
export const MAP = { width: 150, height: 104, right: 16, bottom: 60, smallestStage: 640 };
const MAP_REACH = 24;

const aboveMap = ({ height }: Size): number => height - MAP.bottom - MAP.height - MAP_REACH;
const isUnderMap = (at: Point, size: Size): boolean =>
  size.width >= MAP.smallestStage && at.x > size.width - MAP.right - MAP.width - MAP_REACH && at.y > aboveMap(size);

export const isInView = (at: Point, size: Size): boolean =>
  at.x >= EDGE.left && at.x <= size.width - EDGE.right && at.y >= EDGE.top && at.y <= size.height - EDGE.bottom && !isUnderMap(at, size);

export function nudge(at: Point, size: Size): Point {
  const { width, height } = size;
  const near = at.x > -width && at.x < 2 * width && at.y > -height && at.y < 2 * height;
  if (!near) return { x: width / 2, y: height / 2 };
  const inside = {
    x: Math.max(EDGE.left, Math.min(width - EDGE.right, at.x)),
    y: Math.max(EDGE.top, Math.min(height - EDGE.bottom, at.y))
  };
  return isUnderMap(inside, size) ? { ...inside, y: Math.max(EDGE.top, aboveMap(size)) } : inside;
}

const ENOUGH_TO_START = 12;

function startingPoint(points: Point[], reachX: number, reachY: number): Point {
  const away = ({ x, y }: Point) => Math.max(Math.abs(x) / reachX, Math.abs(y) / reachY);
  const outside = points.filter(point => away(point) > 1);
  if (outside.length === 0 || points.length - outside.length >= ENOUGH_TO_START) return { x: 0, y: 0 };
  return outside.reduce((nearest, point) => (away(point) < away(nearest) ? point : nearest));
}

export function openingCamera(frame: Frame, points: Point[], width: number, height: number): CameraState {
  const ratio = readableRatio(width, height);
  const box = boxOf(points);
  const fits = box && fittingRatio(frame, box, width, height) <= ratio;
  const middle = fits
    ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }
    : startingPoint(points, (width / 2) * unitOf(frame), (height / 2) * unitOf(frame));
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
