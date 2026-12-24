import type { OntologyEdge, OntologyNode } from '../types';

export type Point = { x: number; y: number };

export interface Placement {
  positions: Map<string, Point>;
  anchors: Map<string, string>;
  depths: Map<string, number>;
}

export const NODE_ROOM = 46;
const HIERARCHY = new Set(['subClassOf', 'subPropertyOf', 'instanceOf']);
const FULL_TURN = Math.PI * 2;
const THING = 'http://www.w3.org/2002/07/owl#Thing';

interface Forest {
  roots: string[];
  below: Map<string, string[]>;
  above: Map<string, string>;
}

const byName = (labels: Map<string, string>) => (a: string, b: string): number => {
  const left = (labels.get(a) ?? a).toLowerCase();
  const right = (labels.get(b) ?? b).toLowerCase();
  if (left !== right) return left < right ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

function buildForest(nodes: OntologyNode[], edges: OntologyEdge[]): Forest {
  const labels = new Map(nodes.map(n => [n.id, n.label || n.id] as const));
  const children = new Map<string, Set<string>>();
  const linked = new Map<string, Set<string>>();
  const hasParent = new Set<string>();
  const link = (map: Map<string, Set<string>>, from: string, to: string) => {
    const known = map.get(from);
    if (known) known.add(to);
    else map.set(from, new Set([to]));
  };
  for (const edge of edges) {
    if (edge.from === edge.to || !labels.has(edge.from) || !labels.has(edge.to)) continue;
    if (HIERARCHY.has(edge.type as string)) {
      link(children, edge.to, edge.from);
      hasParent.add(edge.from);
    } else {
      link(linked, edge.from, edge.to);
      link(linked, edge.to, edge.from);
    }
  }
  const order = byName(labels);
  const sorted = [...labels.keys()].sort(order);
  const starts = [
    ...(labels.has(THING) ? [THING] : []),
    ...sorted.filter(id => id !== THING && !hasParent.has(id) && children.has(id)),
    ...sorted.filter(id => hasParent.has(id)),
    ...sorted
  ];

  const below = new Map<string, string[]>();
  const above = new Map<string, string>();
  const seen = new Set<string>();
  const roots: string[] = [];
  const walk = (queue: string[]) => {
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      const next = [
        ...[...(children.get(id) ?? [])].sort(order),
        ...[...(linked.get(id) ?? [])].filter(other => !hasParent.has(other) && !children.has(other)).sort(order)
      ].filter(other => {
        if (seen.has(other)) return false;
        seen.add(other);
        above.set(other, id);
        return true;
      });
      if (next.length > 0) below.set(id, next);
      queue.push(...next);
    }
  };
  for (const start of starts) {
    if (seen.has(start)) continue;
    seen.add(start);
    roots.push(start);
    walk([start]);
  }
  return { roots, below, above };
}

function topDown(forest: Forest): string[] {
  const order = [...forest.roots];
  for (let i = 0; i < order.length; i++) order.push(...(forest.below.get(order[i]) ?? []));
  return order;
}

const LEVEL_GAP = 84;
const MAX_STAGGER = 6;

export function layoutAll(nodes: OntologyNode[], edges: OntologyEdge[], unit = 1): Placement {
  const forest = buildForest(nodes, edges);
  const order = topDown(forest);
  const single = forest.roots.filter(id => !forest.below.has(id));
  const branching = forest.roots.filter(id => forest.below.has(id));
  const centred = branching.length === 1;

  const weight = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const kids = forest.below.get(order[i]) ?? [];
    weight.set(order[i], Math.max(1, kids.reduce((sum, kid) => sum + weight.get(kid)!, 0)));
  }

  const depths = new Map<string, number>();
  const angles = new Map<string, number>();
  const rings: string[][] = [];
  const share = (ids: string[], from: number, width: number, depth: number, next: Array<() => void>) => {
    const total = ids.reduce((sum, id) => sum + weight.get(id)!, 0);
    let at = from;
    for (const id of ids) {
      const slice = (width * weight.get(id)!) / total;
      const start = at;
      angles.set(id, start + slice / 2);
      depths.set(id, depth);
      (rings[depth] ??= []).push(id);
      next.push(() => share(forest.below.get(id) ?? [], start, slice, depth + 1, next));
      at += slice;
    }
  };
  const steps: Array<() => void> = [];
  share(branching, -Math.PI / 2, FULL_TURN, centred ? 0 : 1, steps);
  for (let i = 0; i < steps.length; i++) steps[i]();

  const positions = new Map<string, Point>();
  let outer = 0;
  let bottom = 0;
  let left = 0;
  rings.forEach((ring, depth) => {
    if (!ring) return;
    if (depth === 0) {
      positions.set(ring[0], { x: 0, y: 0 });
      return;
    }
    let gap = FULL_TURN;
    ring.forEach((id, i) => {
      const next = ring[(i + 1) % ring.length];
      const turn = angles.get(next)! - angles.get(id)! + (i === ring.length - 1 ? FULL_TURN : 0);
      if (ring.length > 1) gap = Math.min(gap, turn);
    });
    let radius = outer + LEVEL_GAP;
    const chord = (r: number, rows: number) => 2 * r * Math.sin(Math.min(Math.PI, gap * rows) / 2);
    let rows = 1;
    while (rows < MAX_STAGGER && ring.length > 1 && chord(radius, rows) < NODE_ROOM + 2) rows++;
    if (ring.length > 1 && chord(radius, rows) < NODE_ROOM + 2) {
      radius = Math.max(radius, (NODE_ROOM + 2) / (2 * Math.sin(Math.min(Math.PI, gap * rows) / 2)));
    }
    const wrap = rows > 1 ? ring.length - (ring.length % rows) : ring.length;
    ring.forEach((id, i) => {
      const row = i < wrap ? i % rows : rows + (i - wrap);
      const distance = radius + row * (NODE_ROOM + 2);
      const angle = angles.get(id)!;
      const point = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
      positions.set(id, point);
      outer = Math.max(outer, distance);
    });
  });
  positions.forEach(point => {
    bottom = Math.max(bottom, point.y);
    left = Math.min(left, point.x);
  });
  const columns = Math.max(6, Math.ceil(Math.sqrt(single.length * 2)));
  const start = positions.size > 0 ? { x: Math.max(left, (-columns * LEVEL_GAP) / 2), y: bottom + LEVEL_GAP * 1.5 } : { x: 0, y: 0 };
  single.forEach((id, i) => {
    depths.set(id, 0);
    positions.set(id, { x: start.x + (i % columns) * LEVEL_GAP * 1.3, y: start.y + Math.floor(i / columns) * LEVEL_GAP });
  });
  if (unit !== 1) positions.forEach(point => { point.x *= unit; point.y *= unit; });
  return { positions, anchors: forest.above, depths };
}

class Occupied {
  private readonly cells = new Map<string, Point[]>();

  constructor(private readonly room: number) {}

  add(point: Point): void {
    const key = `${Math.floor(point.x / this.room)}|${Math.floor(point.y / this.room)}`;
    const cell = this.cells.get(key);
    if (cell) cell.push(point);
    else this.cells.set(key, [point]);
  }

  isFree(point: Point): boolean {
    const column = Math.floor(point.x / this.room);
    const row = Math.floor(point.y / this.room);
    for (let x = column - 1; x <= column + 1; x++) {
      for (let y = row - 1; y <= row + 1; y++) {
        for (const other of this.cells.get(`${x}|${y}`) ?? []) {
          if (Math.hypot(other.x - point.x, other.y - point.y) < this.room) return false;
        }
      }
    }
    return true;
  }
}

export function layoutKeeping(
  nodes: OntologyNode[],
  edges: OntologyEdge[],
  shown: Map<string, Point>,
  remembered: Map<string, Point> = new Map(),
  unit = 1
): Placement {
  const fresh = nodes.filter(n => !shown.has(n.id));
  const kept = nodes.length - fresh.length;
  if (kept === 0 || fresh.length > Math.max(300, kept * 3)) return layoutAll(nodes, edges, unit);

  const forest = buildForest(nodes, edges);
  const room = NODE_ROOM * 1.7 * unit;
  const occupied = new Occupied(room);
  const positions = new Map<string, Point>();
  const depths = new Map<string, number>();
  let right = -Infinity;
  let top = Infinity;
  for (const node of nodes) {
    const at = shown.get(node.id);
    if (!at) continue;
    positions.set(node.id, { ...at });
    depths.set(node.id, 0);
    occupied.add(at);
    right = Math.max(right, at.x);
    top = Math.min(top, at.y);
  }

  const neighbours = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    for (const [one, other] of [[edge.from, edge.to], [edge.to, edge.from]]) {
      const known = neighbours.get(one);
      if (known) known.push(other);
      else neighbours.set(one, [other]);
    }
  }
  const anchors = new Map<string, string>();
  const take = (id: string, point: Point, anchor?: string) => {
    positions.set(id, point);
    occupied.add(point);
    if (anchor) anchors.set(id, anchor);
    depths.set(id, anchor ? (depths.get(anchor) ?? 0) + 1 : 1);
  };
  const searches = new Map<string, { outward: number; ring: number; step: number }>();
  const near = (anchor: string): Point => {
    const center = positions.get(anchor)!;
    let search = searches.get(anchor);
    if (!search) {
      const parent = forest.above.get(anchor);
      const from = parent ? positions.get(parent) : undefined;
      search = { outward: from ? Math.atan2(center.y - from.y, center.x - from.x) : Math.PI / 2, ring: 1, step: 0 };
      searches.set(anchor, search);
    }
    for (;; search.ring++, search.step = 0) {
      const distance = room * (search.ring + 0.15);
      const steps = Math.floor((FULL_TURN * distance) / (room * 1.05));
      while (search.step < steps) {
        const i = search.step++;
        const turn = (Math.ceil(i / 2) * (i % 2 === 0 ? 1 : -1) * FULL_TURN) / steps;
        const point = { x: center.x + Math.cos(search.outward + turn) * distance, y: center.y + Math.sin(search.outward + turn) * distance };
        if (occupied.isFree(point)) return point;
      }
    }
  };

  const freshIds = new Set(fresh.map(n => n.id));
  const waiting = topDown(forest).filter(id => freshIds.has(id));
  const later: string[] = [];
  for (const id of waiting) {
    const parent = forest.above.get(id);
    const anchor = parent && positions.has(parent) ? parent : (neighbours.get(id) ?? []).find(other => positions.has(other));
    const before = remembered.get(id);
    if (before && occupied.isFree(before)) take(id, { ...before }, anchor);
    else if (anchor) take(id, near(anchor), anchor);
    else later.push(id);
  }
  let row = 0;
  for (const id of later) {
    const anchor = (neighbours.get(id) ?? []).find(other => positions.has(other));
    if (anchor) take(id, near(anchor), anchor);
    else take(id, { x: right + room * (1.5 + Math.floor(row / 12)), y: top + room * (row++ % 12) });
  }
  return { positions, anchors, depths };
}
