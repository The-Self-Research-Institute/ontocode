import { boxOf, MAP, type Box } from './networkFrame';
import type { Point } from './steadyLayout';

const { width: WIDTH, height: HEIGHT } = MAP;
const MARGIN = 6;
const SMALLEST_VIEW = 6;

export type YAxis = 'up' | 'down';

export interface MapPlan {
  dots: Point[];
  view: { left: number; top: number; width: number; height: number };
  toGraph: (x: number, y: number) => Point;
}

const span = (from: number, to: number, end: number) => {
  const low = Math.max(1, Math.min(end - 1 - SMALLEST_VIEW, from));
  const high = Math.min(end - 1, Math.max(1 + SMALLEST_VIEW, to));
  if (high - low >= SMALLEST_VIEW) return { start: low, length: high - low };
  const start = Math.max(1, Math.min(end - 1 - SMALLEST_VIEW, (low + high - SMALLEST_VIEW) / 2));
  return { start, length: SMALLEST_VIEW };
};

export function planMap(points: Point[], seen: Box, stageWidth: number, yAxis: YAxis): MapPlan | null {
  const box = boxOf(points);
  if (!box || stageWidth < MAP.smallestStage) return null;
  if (seen.minX <= box.minX && seen.maxX >= box.maxX && seen.minY <= box.minY && seen.maxY >= box.maxY) return null;

  const scale = Math.min((WIDTH - 2 * MARGIN) / Math.max(1e-9, box.maxX - box.minX), (HEIGHT - 2 * MARGIN) / Math.max(1e-9, box.maxY - box.minY));
  const middle = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const sign = yAxis === 'up' ? -1 : 1;
  const across = (x: number) => WIDTH / 2 + (x - middle.x) * scale;
  const down = (y: number) => HEIGHT / 2 + sign * (y - middle.y) * scale;
  const edges = [down(seen.minY), down(seen.maxY)];
  const wide = span(across(seen.minX), across(seen.maxX), WIDTH);
  const tall = span(Math.min(...edges), Math.max(...edges), HEIGHT);
  return {
    dots: points.map(point => ({ x: across(point.x), y: down(point.y) })),
    view: { left: wide.start, top: tall.start, width: wide.length, height: tall.length },
    toGraph: (x, y) => ({ x: middle.x + (x - WIDTH / 2) / scale, y: middle.y + (sign * (y - HEIGHT / 2)) / scale })
  };
}

export function paintMap(canvas: HTMLCanvasElement, { dots, view }: MapPlan, dark: boolean): void {
  const pen = canvas.getContext('2d');
  if (!pen) return;
  const sharp = window.devicePixelRatio || 1;
  canvas.width = WIDTH * sharp;
  canvas.height = HEIGHT * sharp;
  pen.scale(sharp, sharp);
  pen.fillStyle = dark ? '#93c5fd' : '#3b82f6';
  dots.forEach(dot => pen.fillRect(dot.x - 1, dot.y - 1, 2, 2));
  pen.strokeStyle = dark ? '#fbbf24' : '#d97706';
  pen.lineWidth = 1.5;
  pen.strokeRect(view.left, view.top, view.width, view.height);
}
