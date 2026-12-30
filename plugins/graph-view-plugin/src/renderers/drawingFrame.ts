import { zoomIdentity, type ZoomTransform } from 'd3';
import type { OntologyEdge } from '../types';

export const LEAST_SCALE = 0.35;
export const READABLE_SCALE = 0.8;
const AFTER_LOADING_MS = 2500;
const ROOM_BESIDE = 130;
const ROOM_ABOVE = 110;
const ROOM_FOR_A_BOX = 36;

interface Point { x: number; y: number }
export interface DrawingFrame { nodeId: string; withGroups: boolean; until: number }

const BRANCH_EDGES = new Set<string>(['subClassOf', 'subPropertyOf', 'instanceOf']);

export function branchOf({ nodeId, withGroups }: DrawingFrame, edges: OntologyEdge[]): Set<string> {
  const ids = new Set([nodeId]);
  for (const { from, to, type } of edges) {
    if (!BRANCH_EDGES.has(type)) continue;
    if (to === nodeId) ids.add(from);
    else if (withGroups && from === nodeId) ids.add(to);
  }
  return ids;
}

export const frameFor = (nodeId: string, withGroups: boolean): DrawingFrame => ({ nodeId, withGroups, until: Date.now() + AFTER_LOADING_MS });

export function frameWhile(nodeId: string, loading: Promise<unknown>): DrawingFrame {
  const frame: DrawingFrame = { nodeId, withGroups: true, until: Infinity };
  void loading.then(() => { frame.until = Date.now() + AFTER_LOADING_MS; });
  return frame;
}

export function neighboursOf(nodeId: string, edges: ReadonlyArray<{ from: string; to: string }>): Set<string> {
  const ids = new Set([nodeId]);
  for (const { from, to } of edges) {
    if (from === nodeId) ids.add(to);
    else if (to === nodeId) ids.add(from);
  }
  return ids;
}

export function withoutStrays<T extends { x?: number; y?: number }>(nodes: readonly T[]): T[] {
  const placed = nodes.filter(n => Number.isFinite(n.x) && Number.isFinite(n.y));
  if (placed.length < 20) return placed;
  const middleOf = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
  const x = middleOf(placed.map(n => n.x!));
  const y = middleOf(placed.map(n => n.y!));
  const away = (n: T) => Math.hypot(n.x! - x, n.y! - y);
  const nearly = placed.map(away).sort((a, b) => a - b)[Math.floor(placed.length * 0.98) - 1];
  return placed.filter(n => away(n) <= nearly * 2);
}

export function transformAround(points: Point[], heart: Point | null, width: number, height: number, maxScale: number, leastScale: number): ZoomTransform {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const left = Math.min(...xs) - ROOM_BESIDE;
  const right = Math.max(...xs) + ROOM_BESIDE;
  const top = Math.min(...ys) - ROOM_ABOVE;
  const bottom = Math.max(...ys) + ROOM_ABOVE;
  const fitting = Math.min(width / (right - left), height / (bottom - top));
  const scale = Math.max(leastScale, Math.min(maxScale, fitting));
  const around = fitting < scale ? heart : null;
  const middle = around ?? { x: (left + right) / 2, y: (top + bottom) / 2 };
  const groupsAbove = scale * (middle.y - top - ROOM_ABOVE) + ROOM_FOR_A_BOX;
  const down = around && leastScale === READABLE_SCALE ? Math.min(height / 2, Math.max(height / 5, groupsAbove)) : height / 2;
  return zoomIdentity.translate(width / 2 - scale * middle.x, down - scale * middle.y).scale(scale);
}
