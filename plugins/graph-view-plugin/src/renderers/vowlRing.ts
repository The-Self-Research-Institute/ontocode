export interface Ringed {
  id: string;
  type?: string;
  label?: string;
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

type Edge = { from: string; to: string; type?: string };

const GAP = 30;
const WIDER_THAN_TALL = 1.35;
const LEAST_RADIUS = 230;
const FITS_ONE_RING = 24;
const FAMILY_FILLS = ['#5b7fb8', '#2f8f80', '#8a6bb8', '#b0744a', '#a85a7c', '#6f8a3a'];

const RULE_LINKS = new Set(['restriction', 'equivalentClass', 'disjointWith']);

export function ruledWith(nodeId: string, edges: ReadonlyArray<Edge>): string[] {
  return edges.filter(e => RULE_LINKS.has(e.type ?? '') && (e.from === nodeId || e.to === nodeId))
    .map(e => (e.from === nodeId ? e.to : e.from));
}

export function familiesOf(edges: ReadonlyArray<Edge>): Map<string, string> {
  const families = new Map<string, string>();
  for (const { from, to, type } of edges) {
    if (type === 'subClassOf' && !families.has(from)) families.set(from, to);
  }
  return families;
}

export function familyFills(nodes: ReadonlyArray<Ringed>, centreId: string, families: Map<string, string>): Map<string, string> {
  const members = nodes.filter(n => n.type === 'class' && n.id !== centreId && families.get(n.id) !== centreId);
  const names = [...new Set(members.map(n => families.get(n.id)).filter((f): f is string => !!f))].sort();
  if (names.length < 2) return new Map();
  return new Map(members.flatMap(n => {
    const family = families.get(n.id);
    return family ? [[n.id, FAMILY_FILLS[names.indexOf(family) % FAMILY_FILLS.length]] as const] : [];
  }));
}

function stepsFrom(centreId: string, edges: ReadonlyArray<Edge>): Map<string, number> {
  const links = new Map<string, string[]>();
  for (const { from, to } of edges) {
    links.set(from, [...(links.get(from) ?? []), to]);
    links.set(to, [...(links.get(to) ?? []), from]);
  }
  const steps = new Map([[centreId, 0]]);
  for (const [id, step] of steps) {
    for (const next of links.get(id) ?? []) {
      if (!steps.has(next)) steps.set(next, step + 1);
    }
  }
  return steps;
}

export function placeRing<T extends Ringed>(
  nodes: T[], edges: ReadonlyArray<Edge>, centreId: string,
  radiusOf: (node: T) => number, centre: { x: number; y: number }, families: Map<string, string>
): boolean {
  const middle = nodes.find(n => n.id === centreId);
  if (!middle) return false;
  const put = (node: T, x: number, y: number) => Object.assign(node, { x, y, fx: x, fy: y });
  put(middle, centre.x, centre.y);
  const steps = stepsFrom(centreId, edges);
  const far = nodes.length;
  const stepOf = (n: T) => steps.get(n.id) ?? far;
  const orderOf = (n: T) => `${families.get(n.id) ?? ''} ${n.label ?? n.id}`;
  const around = nodes.filter(n => n !== middle)
    .sort((a, b) => stepOf(a) - stepOf(b) || orderOf(a).localeCompare(orderOf(b), undefined, { numeric: true }));
  if (!around.length) return true;
  const spacing = 2 * Math.max(...around.map(radiusOf)) + GAP;
  let radius = Math.max(LEAST_RADIUS, radiusOf(middle) + spacing);
  let at = 0;
  for (let ring = 0; at < around.length; ring++) {
    const step = stepOf(around[at]);
    const waiting = around.filter((n, i) => i >= at && stepOf(n) === step).length;
    const roomForAll = waiting * spacing / (2 * Math.PI);
    radius = Math.max(radius, waiting <= FITS_ONE_RING ? roomForAll : Math.min(roomForAll, radius + spacing * ring));
    const count = waiting <= FITS_ONE_RING ? waiting : Math.min(waiting, Math.max(1, Math.floor(2 * Math.PI * radius / spacing)));
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * (i + (ring % 2) / 2)) / count - Math.PI / 2;
      put(around[at + i], centre.x + radius * WIDER_THAN_TALL * Math.cos(angle), centre.y + radius * Math.sin(angle));
    }
    at += count;
    radius += spacing * 1.15;
  }
  return true;
}
