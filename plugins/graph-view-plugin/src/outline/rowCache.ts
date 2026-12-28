import type { FoldMap } from './folds';
import { COPY, type OutlineRow, type OutlineWanted } from './outlineApi';

const BLOCK = 500;
const MOST_BLOCKS = 4;
const MOST_PIECES = 120;

export function rowsAround(map: FoldMap, visible: number, top: number, height: number, margin: number): number[] {
  const first = Math.floor(top);
  const last = Math.ceil(top + height);
  const rows: number[] = [];
  for (const [from, to] of [[first, last], [last, last + margin], [first - margin, first]]) {
    for (let at = Math.max(0, from); at < Math.min(visible, to); at++) rows.push(map.toRow(at));
  }
  return rows;
}

export function wholeBlocks(rows: number[], total: number): number[] {
  const blocks = [...new Set(rows.map(row => Math.floor(row / BLOCK)))].sort((a, b) => a - b);
  if (blocks.length > MOST_BLOCKS) return rows;
  return blocks.flatMap(block => Array.from({ length: Math.min(BLOCK, total - block * BLOCK) }, (_, i) => block * BLOCK + i));
}

export interface Pieces { text: string; rows: Set<number> }

export function piecesOf(wanted: number[]): Pieces {
  const pieces: Array<[number, number]> = [];
  const rows = new Set<number>();
  for (const row of wanted) {
    const last = pieces[pieces.length - 1];
    if (last && row === last[1] + 1) last[1] = row;
    else if (pieces.length === MOST_PIECES) break;
    else pieces.push([row, row]);
    rows.add(row);
  }
  return { text: pieces.map(([from, to]) => (from === to ? String(from) : `${from}-${to}`)).join(','), rows };
}

export class RowCache {
  private rows = new Map<number, OutlineRow>();

  get size(): number {
    return this.rows.size;
  }

  get(row: number): OutlineRow | undefined {
    return this.rows.get(row);
  }

  add(rows: OutlineRow[]): void {
    for (const row of rows) this.rows.set(row.row, row);
  }

  parentsOf(row: OutlineRow): OutlineRow[] {
    const parents: OutlineRow[] = [];
    for (let at = this.rows.get(row.parent); at; at = this.rows.get(at.parent)) parents.push(at);
    return parents.reverse();
  }

  find({ id, under }: OutlineWanted): OutlineRow | undefined {
    for (const row of this.rows.values()) {
      if (row.id !== id) continue;
      if (under === undefined ? !(row.flags & COPY) : this.rows.get(row.parent)?.id === under) return row;
    }
    return undefined;
  }

  change(id: string, change: (row: OutlineRow) => Partial<OutlineRow>): void {
    for (const row of this.rows.values()) if (row.id === id) this.rows.set(row.row, { ...row, ...change(row) });
  }

  keepOnly(wanted: Iterable<number>): void {
    const kept = new Map<number, OutlineRow>();
    for (const number of wanted) {
      for (let row = this.rows.get(number); row && !kept.has(row.row); row = this.rows.get(row.parent)) kept.set(row.row, row);
    }
    this.rows = kept;
  }
}
