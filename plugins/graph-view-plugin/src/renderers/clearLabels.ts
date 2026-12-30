export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelBox extends Box {
  along?: { x: number; y: number };
}

interface Card {
  x?: number;
  y?: number;
  size?: number;
}

const CELL_WIDTH = 200;
const CELL_HEIGHT = 40;
const GAP = 3;
const SHIFTS = [-0.15, 0.15, -0.3, 0.3];
const STEPS = 40;
const MOST_LABELS = 600;

const occupancy = () => {
  const cells = new Map<string, Box[]>();
  const visit = (box: Box, seen: (key: string) => boolean): boolean => {
    for (let column = Math.floor((box.x - box.w / 2) / CELL_WIDTH); column <= Math.floor((box.x + box.w / 2) / CELL_WIDTH); column++) {
      for (let row = Math.floor((box.y - box.h / 2) / CELL_HEIGHT); row <= Math.floor((box.y + box.h / 2) / CELL_HEIGHT); row++) {
        if (seen(`${column}:${row}`)) return true;
      }
    }
    return false;
  };
  const overlaps = (a: Box, b: Box) =>
    Math.abs(a.x - b.x) * 2 < a.w + b.w + GAP && Math.abs(a.y - b.y) * 2 < a.h + b.h + GAP;
  return {
    taken: (box: Box) => visit(box, key => !!cells.get(key)?.some(other => overlaps(box, other))),
    take: (box: Box) => {
      visit(box, key => {
        const held = cells.get(key);
        if (held) held.push(box);
        else cells.set(key, [box]);
        return false;
      });
    }
  };
};

function* spotsAround({ x, y, w, h, along }: LabelBox): Generator<Box> {
  if (along) {
    for (const shift of SHIFTS) yield { x: x + along.x * shift, y: y + along.y * shift, w, h };
  }
  for (let step = 1; step <= STEPS; step++) {
    yield { x, y: y - step * (h + GAP), w, h };
    yield { x, y: y + step * (h + GAP), w, h };
  }
}

export function clearSpots(cards: Box[], labels: LabelBox[]): { x: number; y: number }[] {
  const held = occupancy();
  cards.forEach(held.take);
  const spots = labels.map(({ x, y }) => ({ x, y }));
  const hidden: number[] = [];
  labels.forEach((label, i) => {
    if (held.taken(label)) hidden.push(i);
    else held.take(label);
  });
  for (const i of hidden) {
    for (const spot of spotsAround(labels[i])) {
      if (held.taken(spot)) continue;
      held.take(spot);
      spots[i] = { x: spot.x, y: spot.y };
      break;
    }
  }
  return spots;
}

export function clearLabelsOfCards(
  texts: SVGTextElement[],
  backs: SVGRectElement[],
  edges: any[],
  cards: Card[],
  cardWidth: (size: number) => number,
  nodeSize: number
): void {
  const shown: number[] = [];
  for (let i = 0; i < edges.length && shown.length < MOST_LABELS; i++) {
    if (!edges[i].__culled && texts[i]?.textContent) shown.push(i);
  }
  const spots = clearSpots(
    cards.map(card => {
      const size = card.size || nodeSize;
      return { x: card.x ?? 0, y: card.y ?? 0, w: cardWidth(size), h: size * 2.6 };
    }),
    shown.map(i => {
      const { source, target, __chipW, __chipH } = edges[i];
      return {
        x: Number(texts[i].getAttribute('x')),
        y: Number(texts[i].getAttribute('y')),
        w: __chipW ?? 0,
        h: __chipH ?? 0,
        along: { x: (target.x ?? 0) - (source.x ?? 0), y: (target.y ?? 0) - (source.y ?? 0) }
      };
    })
  );
  shown.forEach((i, at) => {
    const { x, y } = spots[at];
    texts[i].setAttribute('x', String(x));
    texts[i].setAttribute('y', String(y));
    backs[i]?.setAttribute('x', String(x - (edges[i].__chipW ?? 0) / 2));
    backs[i]?.setAttribute('y', String(y - (edges[i].__chipH ?? 0) / 2));
  });
}
