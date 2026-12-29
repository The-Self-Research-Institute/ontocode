import type Sigma from 'sigma';

type NameSide = 'right' | 'left' | 'below' | 'above';
export interface NamedDot { id: string; x: number; y: number; reach: number; width: number; rank: number }
export interface Names { hidden: Set<string>; sides: Map<string, NameSide> }
export interface Box { id?: string; x: number; y: number; width: number; height: number }

const REST_MS = 120;
const NAME_SIZE = 14;
const NAME_HEIGHT = NAME_SIZE + 2;
const GAP = 4;
const FONT = `${NAME_SIZE}px sans-serif`;
const SHELF = 32;
const SIDES: NameSide[] = ['right', 'left', 'below', 'above'];

export const noNames = (): Names => ({ hidden: new Set(), sides: new Map() });

const touch = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

class Shelves {
  private readonly shelves = new Map<number, Box[]>();

  private *near({ y, height }: Box): Iterable<number> {
    for (let shelf = Math.floor(y / SHELF); shelf <= Math.floor((y + height) / SHELF); shelf++) yield shelf;
  }

  add(box: Box): void {
    for (const shelf of this.near(box)) {
      const boxes = this.shelves.get(shelf);
      if (boxes) boxes.push(box);
      else this.shelves.set(shelf, [box]);
    }
  }

  touches(box: Box, besides?: string): boolean {
    for (const shelf of this.near(box)) {
      if (this.shelves.get(shelf)?.some(other => (besides === undefined || other.id !== besides) && touch(box, other))) return true;
    }
    return false;
  }
}

function boxAt({ x, y, reach, width }: NamedDot, side: NameSide): Box {
  const size = { width: width + 2 * GAP, height: NAME_HEIGHT };
  if (side === 'right') return { x: x + reach, y: y - NAME_HEIGHT / 2, ...size };
  if (side === 'left') return { x: x - reach - size.width, y: y - NAME_HEIGHT / 2, ...size };
  return { x: x - size.width / 2, y: side === 'below' ? y + reach + GAP : y - reach - GAP - NAME_HEIGHT, ...size };
}

export function arrangeNames(dots: NamedDot[], stageWidth = Infinity, before: Names = noNames(), taken: Box[] = []): Names {
  const names: Names = noNames();
  const kept = new Shelves();
  const spots = new Shelves();
  taken.forEach(box => spots.add(box));
  for (const { id, x, y, reach } of dots) spots.add({ id, x: x - reach, y: y - reach, width: 2 * reach, height: 2 * reach });
  const order = [...dots].sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
  for (const dot of order) {
    const last = before.sides.get(dot.id);
    let chosen: { side: NameSide; box: Box } | null = null;
    for (const side of last ? [last, ...SIDES] : SIDES) {
      const box = boxAt(dot, side);
      if (kept.touches(box)) continue;
      const isClear = box.x >= 0 && box.x + box.width <= stageWidth && !spots.touches(box, dot.id);
      if (isClear || !chosen) chosen = { side, box };
      if (isClear) break;
    }
    if (!chosen) {
      names.hidden.add(dot.id);
      continue;
    }
    kept.add(chosen.box);
    if (chosen.side !== 'right') names.sides.set(dot.id, chosen.side);
  }
  return names;
}

const changed = (a: Names, b: Names): string[] =>
  [...new Set([...a.hidden, ...b.hidden, ...a.sides.keys(), ...b.sides.keys()])]
    .filter(id => a.hidden.has(id) !== b.hidden.has(id) || a.sides.get(id) !== b.sides.get(id));

export function keepNamesApart(renderer: Sigma, names: { current: Names }, first: (id: string) => boolean, taken: () => Box[] = () => []): () => void {
  const pen = document.createElement('canvas').getContext('2d');
  if (pen) pen.font = FONT;
  const widths = new Map<string, number>();
  const widthOf = (name: string): number => {
    let width = widths.get(name);
    if (width === undefined) {
      width = pen ? pen.measureText(name).width : name.length * NAME_SIZE * 0.55;
      widths.set(name, width);
    }
    return width;
  };

  const tidy = () => {
    const dots: NamedDot[] = [];
    for (const id of new Set([...renderer.getNodeDisplayedLabels(), ...names.current.hidden])) {
      const node = renderer.getNodeDisplayData(id);
      if (!node?.label) continue;
      dots.push({
        id, ...renderer.framedGraphToViewport(node), reach: renderer.scaleSize(node.size), width: widthOf(node.label),
        rank: first(id) ? Number.MAX_SAFE_INTEGER : node.size
      });
    }
    const next = arrangeNames(dots, renderer.getDimensions().width, names.current, taken());
    const nodes = changed(names.current, next);
    if (nodes.length === 0) return;
    const isAnyBack = nodes.some(id => names.current.hidden.has(id) && !next.hidden.has(id));
    names.current = next;
    renderer.refresh({ partialGraph: { nodes }, skipIndexation: !isAnyBack });
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(tidy, REST_MS);
  };
  renderer.on('afterRender', later);
  later();
  return () => {
    clearTimeout(timer);
    renderer.off('afterRender', later);
    names.current = noNames();
  };
}
