import { endId } from './localGraphLayout';
import type { SimLink, SimNode } from './localGraphLayout';

const RING = 110;

export function startAround(nodes: SimNode[], links: SimLink[], focusId: string | null, middleX: number, middleY: number): void {
  const focus = nodes.find(node => node.id === focusId);
  if (!focus) return;
  if (nodes.every(node => node.x !== undefined && node.y !== undefined)) {
    moveTo(nodes, middleX - (focus.x ?? 0), middleY - (focus.y ?? 0));
    return;
  }
  const outer = outerNodes(nodes, links);
  const weights = new Map<string, number>();
  for (const node of [...nodes].sort((a, b) => b.depthFromFocus - a.depthFromFocus)) {
    const below = (outer.get(node.id) ?? []).reduce((sum, other) => sum + (weights.get(other.id) ?? 1), 0);
    weights.set(node.id, Math.max(1, below));
  }
  const queue = [{ node: focus, from: -Math.PI / 4, to: Math.PI * 1.75 }];
  for (const { node, from, to } of queue) {
    const angle = (from + to) / 2;
    node.x = middleX + Math.cos(angle) * RING * node.depthFromFocus;
    node.y = middleY + Math.sin(angle) * RING * node.depthFromFocus;
    let start = from;
    for (const other of outer.get(node.id) ?? []) {
      const share = ((to - from) * (weights.get(other.id) ?? 1)) / (weights.get(node.id) ?? 1);
      queue.push({ node: other, from: start, to: start + share });
      start += share;
    }
  }
}

function moveTo(nodes: SimNode[], dx: number, dy: number): void {
  for (const node of nodes) {
    node.x = (node.x ?? 0) + dx;
    node.y = (node.y ?? 0) + dy;
  }
}

function outerNodes(nodes: SimNode[], links: SimLink[]): Map<string, SimNode[]> {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const placed = new Set<string>();
  const outer = new Map<string, SimNode[]>();
  for (const link of links) {
    const ends = [byId.get(endId(link.source)), byId.get(endId(link.target))];
    for (const [inner, other] of [ends, [...ends].reverse()]) {
      if (!inner || !other || other.depthFromFocus !== inner.depthFromFocus + 1 || placed.has(other.id)) continue;
      placed.add(other.id);
      outer.set(inner.id, [...(outer.get(inner.id) ?? []), other]);
    }
  }
  return outer;
}
