import * as d3 from 'd3';
import type { NodeType, OntologyEdge, OntologyNode } from '../types';

export interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  label: string;
  type: NodeType;
  depthFromFocus: number;
  degree: number;
  nameBelow?: boolean;
}

export interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  id: string;
  type: string;
  word: string;
  conflict?: boolean;
  along?: number;
  lift?: number;
  source: string | SimNode;
  target: string | SimNode;
}

export type NamedEdge = OntologyEdge & { name?: string; conflict?: boolean };

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const CROWDED_LINKS = 14;
export const MAX_LINKS_WITH_WORDS = 45;
export const NODE_KINDS: ReadonlyArray<[NodeType, string]> = [
  ['class', 'Class'],
  ['individual', 'Individual'],
  ['objectProperty', 'Object property'],
  ['dataProperty', 'Data property'],
  ['annotation', 'Annotation property']
];

const EDGE_WORDS: Record<string, string> = {
  subClassOf: 'kind of',
  instanceOf: 'is a',
  disjointWith: 'cannot overlap',
  equivalentClass: 'same as'
};
const MAX_NODES_FOR_NAME_FORCE = 400;
const NAME_ROW_HEIGHT = 34;
const WORD_POSITIONS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74];
const WORD_LIFTS = [0, -10, 10];
const LARGEST_SCALE = 1.6;
const STEPS_ALONG_LINK = 20;

export function nearby(nodes: OntologyNode[], edges: OntologyEdge[], focusNodeId: string | null, depth: number): { nodes: SimNode[]; links: SimLink[] } {
  if (!focusNodeId) return { nodes: [], links: [] };
  const nodeMap = new Map<string, OntologyNode>();
  for (const n of nodes) nodeMap.set(n.id, n);
  if (!nodeMap.has(focusNodeId)) {
    return { nodes: [], links: [] };
  }

  const adjacency = new Map<string, Array<{ neighbor: string; edge: OntologyEdge }>>();
  for (const edge of edges) {
    pushAdj(adjacency, edge.from, edge.to, edge);
    pushAdj(adjacency, edge.to, edge.from, edge);
  }

  const depthOf = new Map<string, number>([[focusNodeId, 0]]);
  const queue: string[] = [focusNodeId];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    const curDepth = depthOf.get(cur) ?? 0;
    if (curDepth >= depth) continue;
    const neighbors = adjacency.get(cur) ?? [];
    for (const { neighbor } of neighbors) {
      if (depthOf.has(neighbor)) continue;
      depthOf.set(neighbor, curDepth + 1);
      queue.push(neighbor);
    }
  }

  const degree = new Map<string, number>();
  const includedEdges: OntologyEdge[] = [];
  for (const edge of edges) {
    if (depthOf.has(edge.from) && depthOf.has(edge.to)) {
      includedEdges.push(edge);
      degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
      degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
    }
  }

  const simNodes: SimNode[] = [];
  for (const [id, d] of depthOf) {
    const node = nodeMap.get(id);
    if (!node) continue;
    simNodes.push({
      id,
      label: node.label || (id.split('#').pop() || id),
      type: node.type,
      depthFromFocus: d,
      degree: degree.get(id) ?? 0
    });
  }
  return { nodes: simNodes, links: toLinks(includedEdges) };
}

function pushAdj(
  map: Map<string, Array<{ neighbor: string; edge: OntologyEdge }>>,
  from: string,
  to: string,
  edge: OntologyEdge
): void {
  const list = map.get(from);
  if (list) list.push({ neighbor: to, edge });
  else map.set(from, [{ neighbor: to, edge }]);
}

export function toLinks(edges: NamedEdge[]): SimLink[] {
  const seen = new Set<string>();
  const links: SimLink[] = [];
  for (const edge of edges) {
    const key = [edge.from, edge.to, edge.name || edge.type].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({
      id: edge.id,
      type: edge.type,
      word: edge.name || EDGE_WORDS[edge.type] || '',
      conflict: edge.type === 'disjointWith' && edge.conflict === true,
      source: edge.from,
      target: edge.to
    });
  }
  return links;
}

export function endId(end: string | SimNode): string {
  return typeof end === 'string' ? end : end.id;
}

export function touches(link: SimLink, id: string | null): boolean {
  return endId(link.source) === id || endId(link.target) === id;
}

export function showsWord(link: SimLink, linkCount: number, focusId: string | null): boolean {
  return !!link.conflict || linkCount <= CROWDED_LINKS || touches(link, focusId);
}

export function nameForce(): d3.Force<SimNode, SimLink> {
  let nodes: SimNode[] = [];
  const force = (() => {
    if (nodes.length > MAX_NODES_FOR_NAME_FORCE) return;
    nodes.forEach((a, i) => {
      for (const b of nodes.slice(i + 1)) keepNamesApart(a, b);
    });
  }) as d3.Force<SimNode, SimLink>;
  force.initialize = (all) => { nodes = all; };
  return force;
}

function keepNamesApart(a: SimNode, b: SimNode): void {
  const room = (a.label.length + b.label.length) * 3.3 + 10;
  const dx = x(b) - x(a);
  const dy = y(b) - y(a);
  if (Math.abs(dx) >= room || Math.abs(dy) >= NAME_ROW_HEIGHT) return;
  const push = (NAME_ROW_HEIGHT - Math.abs(dy)) * 0.3 * (dy < 0 ? -1 : 1);
  a.y = y(a) - push;
  b.y = y(b) + push;
}

export function edgePoint(link: SimLink, end: 'source' | 'target', radius: (node: SimNode) => number): [number, number] {
  const from = link[end] as SimNode;
  const to = link[end === 'source' ? 'target' : 'source'] as SimNode;
  const dx = x(to) - x(from);
  const dy = y(to) - y(from);
  const length = Math.hypot(dx, dy) || 1;
  const gap = radius(from) + 2;
  return [x(from) + (dx / length) * gap, y(from) + (dy / length) * gap];
}

export function wordPoint(link: SimLink): [number, number] {
  const from = link.source as SimNode;
  const to = link.target as SimNode;
  const along = link.along ?? 0.5;
  return [x(from) + (x(to) - x(from)) * along, y(from) + (y(to) - y(from)) * along + 3 + (link.lift ?? 0)];
}

export function placeNames(nodes: SimNode[], links: SimLink[], radius: (node: SimNode) => number): void {
  for (const node of nodes) {
    const own = links.filter(link => touches(link, node.id));
    const crossed = (nameBelow: boolean): number => {
      const box = nameBox({ ...node, nameBelow }, radius(node));
      return own.reduce((sum, link) => sum + stepsInside(link, box), 0);
    };
    node.nameBelow = crossed(true) < crossed(false);
  }
}

function stepsInside(link: SimLink, box: Box): number {
  const from = link.source as SimNode;
  const to = link.target as SimNode;
  let inside = 0;
  for (let step = 0; step <= STEPS_ALONG_LINK; step++) {
    const px = x(from) + ((x(to) - x(from)) * step) / STEPS_ALONG_LINK;
    const py = y(from) + ((y(to) - y(from)) * step) / STEPS_ALONG_LINK;
    if (px > box.left && px < box.right && py > box.top && py < box.bottom) inside++;
  }
  return inside;
}

export function nameOffset(node: SimNode, radius: number): number {
  return node.nameBelow ? radius + 13 : -radius - 4;
}

export function placeWords(nodes: SimNode[], links: SimLink[], radius: (node: SimNode) => number): void {
  const taken = nodes.flatMap(node => [nameBox(node, radius(node)), circleBox(node, radius(node))]);
  for (const link of links) {
    if (link.word) taken.push(placeWord(link, taken));
  }
}

function placeWord(link: SimLink, taken: Box[]): Box {
  const from = link.source as SimNode;
  const to = link.target as SimNode;
  const half = link.word.length * 2.7 + 2;
  const options = WORD_POSITIONS.flatMap(along => WORD_LIFTS.map(lift => {
    const cx = x(from) + (x(to) - x(from)) * along;
    const cy = y(from) + (y(to) - y(from)) * along + lift;
    const box = { left: cx - half, top: cy - 7, right: cx + half, bottom: cy + 5 };
    const covered = taken.reduce((sum, other) => sum + overlap(box, other), 0);
    return { along, lift, box, cost: covered + Math.abs(along - 0.5) + Math.abs(lift) / 100 };
  }));
  const best = options.reduce((a, b) => (b.cost < a.cost ? b : a));
  link.along = best.along;
  link.lift = best.lift;
  return best.box;
}

export function fitTransform(nodes: SimNode[], width: number, height: number, radius: (node: SimNode) => number): d3.ZoomTransform {
  const boxes = nodes.map(node => {
    const half = Math.max(16, node.label.length * 3.1);
    return { left: x(node) - half, right: x(node) + half, top: y(node) - radius(node) - (node.nameBelow ? 6 : 18), bottom: y(node) + radius(node) + (node.nameBelow ? 18 : 6) };
  });
  const left = Math.min(...boxes.map(b => b.left));
  const right = Math.max(...boxes.map(b => b.right));
  const top = Math.min(...boxes.map(b => b.top));
  const bottom = Math.max(...boxes.map(b => b.bottom));
  const scale = Math.min(LARGEST_SCALE, width / (right - left), height / (bottom - top));
  return d3.zoomIdentity
    .translate(width / 2 - (scale * (left + right)) / 2, height / 2 - (scale * (top + bottom)) / 2)
    .scale(scale);
}

function nameBox(node: SimNode, radius: number): Box {
  const half = node.label.length * 3.2 + 3;
  const middle = y(node) + nameOffset(node, radius) - 4;
  return { left: x(node) - half, top: middle - 8, right: x(node) + half, bottom: middle + 7 };
}

function circleBox(node: SimNode, radius: number): Box {
  const reach = radius + 2;
  return { left: x(node) - reach, top: y(node) - reach, right: x(node) + reach, bottom: y(node) + reach };
}

function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

function x(node: SimNode): number {
  return node.x ?? 0;
}

function y(node: SimNode): number {
  return node.y ?? 0;
}
