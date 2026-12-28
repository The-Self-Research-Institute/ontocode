import { chunks } from '../services/graphBranches';
import { foldMap, type Fold, type FoldMap, type Folds } from './folds';
import { MOST_PLACES, type OutlineApi, type OutlinePage, type OutlinePlace, type OutlineRow, type OutlineWanted } from './outlineApi';
import { isInView, topToShow } from './pins';
import { piecesOf, rowsAround, wholeBlocks, type RowCache } from './rowCache';
import { readShape, type OutlineShape } from './shape';

const ROWS_BEFORE_MEASURED = 40;
const MOST_PARENTS_REMEMBERED = 50;
export const AHEAD = 300;

export interface Kept {
  top: number;
  height: number;
  rowHeight: number;
  seen: Array<{ wanted: OutlineWanted; at: number }>;
  above: OutlineWanted[];
  folds: Folds;
  cursor: { wanted: OutlineWanted; depth: number; seen: boolean } | null;
}

export interface Screen {
  top: number;
  height: number;
  rowHeight: number;
  visible: number;
  folds: Folds;
  map: FoldMap;
  rows: RowCache;
  cursor: number;
}

interface Settled {
  folds: Folds;
  map: FoldMap;
  top: number;
  cursor: number;
}

export type Arranged = Settled & { page: OutlinePage; shape: OutlineShape | null };

export function remember({ top, height, rowHeight, visible, folds, map, rows, cursor }: Screen): Kept {
  const nameOf = (row: OutlineRow): OutlineWanted => ({ id: row.id, under: rows.get(row.parent)?.id });
  const onScreen = rowsAround(map, visible, top, height, 0).flatMap(row => rows.get(row) ?? []);
  const parents = onScreen.length > 0 ? rows.parentsOf(onScreen[0]).filter(parent => parent.row > 0).reverse() : [];
  const picked = rows.get(cursor);
  return {
    top, height, rowHeight, folds,
    seen: onScreen.map(row => ({ wanted: nameOf(row), at: map.toVisible(row.row) })),
    above: parents.slice(0, MOST_PARENTS_REMEMBERED).map(({ id }) => ({ id })),
    cursor: picked ? { wanted: nameOf(picked), depth: picked.depth, seen: isInView(map.toVisible(picked.row), picked.depth, top, height) } : null
  };
}

const askedOf = ({ seen, above, folds, cursor }: Kept): OutlineWanted[] => [
  ...seen.map(({ wanted }) => wanted),
  ...above,
  ...[...folds.except.keys()].map(id => ({ id })),
  ...(cursor ? [cursor.wanted] : [])
];

function topAfter({ top, height, seen }: Kept, map: FoldMap, places: Array<OutlinePlace | null>, above: Array<OutlinePlace | null>): number {
  const shifts = places.flatMap((place, i) => (place ? [map.toVisible(place.row) - seen[i].at] : []));
  if (shifts.length > 0) return top + shifts.reduce((least, shift) => (Math.abs(shift) < Math.abs(least) ? shift : least));
  const parent = above.find(place => place !== null);
  return parent ? topToShow(map.toVisible(parent.row), 0, height) : top;
}

function settle(kept: Kept, places: Array<OutlinePlace | null>, shape: OutlineShape | null): Settled {
  const left = [...places];
  const seen = left.splice(0, kept.seen.length);
  const above = left.splice(0, kept.above.length);
  const except = new Map<string, Fold>();
  for (const id of kept.folds.except.keys()) {
    const place = left.shift();
    if (place && place.below > 0) except.set(id, place);
  }
  const folds: Folds = { allClosed: kept.folds.allClosed, except };
  const map = foldMap(folds, shape);
  const cursor = left[0]?.row ?? -1;
  const top = topAfter(kept, map, seen, above);
  const at = map.toVisible(cursor);
  const follow = cursor >= 0 && kept.cursor?.seen && !isInView(at, kept.cursor.depth, top, kept.height);
  return { folds, map, cursor, top: follow ? topToShow(at, kept.cursor!.depth, kept.height) : top };
}

export async function findAgain(
  api: OutlineApi,
  kept: Kept,
  isCurrent: (reply: { revision: string; total: number }) => boolean,
  signal: AbortSignal
): Promise<Arranged | 'same' | null> {
  const replies: Awaited<ReturnType<OutlineApi['places']>>[] = [];
  const newest = () => replies[0]?.revision ?? '';
  for (const part of chunks(askedOf(kept), MOST_PLACES)) replies.push(await api.places(part, newest(), signal));
  if (replies.length > 0 && replies.every(isCurrent)) return 'same';
  const drawn = kept.folds.allClosed ? await api.shape(newest(), signal) : null;
  const shape = drawn && readShape(drawn.shape);
  const settled = settle(kept, replies.flatMap(reply => reply.places), shape);
  const total = replies[0]?.total ?? shape?.rows ?? Infinity;
  const rows = rowsAround(settled.map, total - settled.map.hidden, settled.top, kept.height || ROWS_BEFORE_MEASURED, AHEAD);
  const { cursor } = settled;
  const wanted = cursor < 0 ? rows : [cursor, ...rows.filter(row => row !== cursor)];
  const page = await api.page(piecesOf(wholeBlocks(wanted, total)).text || '0', true, drawn?.revision ?? newest(), signal);
  const steady = [...replies, ...(drawn ? [drawn] : [])].every(reply => reply.revision === page.revision);
  return steady ? { ...settled, page, shape } : null;
}
