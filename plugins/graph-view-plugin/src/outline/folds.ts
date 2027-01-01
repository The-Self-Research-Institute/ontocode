import { bisectLeft } from 'd3';
import type { OutlineShape } from './shape';

export interface Fold { row: number; below: number }

export interface Folds {
  readonly allClosed: boolean;
  readonly except: ReadonlyMap<string, Fold>;
}

export const ALL_OPEN: Folds = { allClosed: false, except: new Map() };
export const ALL_CLOSED: Folds = { allClosed: true, except: new Map() };

export const isClosed = (folds: Folds, id: string): boolean => folds.allClosed !== folds.except.has(id);

export function setClosed(folds: Folds, closed: boolean, rows: Array<Fold & { id: string }>): Folds {
  const except = new Map(folds.except);
  for (const { id, row, below } of rows) {
    if (closed === folds.allClosed) except.delete(id);
    else except.set(id, { row, below });
  }
  return { allClosed: folds.allClosed, except };
}

export function foldMap(folds: Folds, shape: OutlineShape | null): FoldMap {
  if (!folds.allClosed) return new FoldMap(folds.except.values());
  if (!shape) return new FoldMap([]);
  const open = new Set([0, ...[...folds.except.values()].map(fold => fold.row)]);
  const closed: Fold[] = [];
  for (const parent of open) {
    const end = parent + shape.below[parent];
    for (let row = parent + 1; row <= end; row += shape.below[row] + 1) {
      if (!open.has(row)) closed.push({ row, below: shape.below[row] });
    }
  }
  return new FoldMap(closed);
}

export class FoldMap {
  private readonly heads: number[] = [];
  private readonly places: number[] = [];
  private readonly lengths: number[] = [];
  readonly hidden: number;

  constructor(folds: Iterable<Fold>) {
    let covered = -1;
    let hidden = 0;
    for (const { row, below } of [...folds].sort((a, b) => a.row - b.row)) {
      if (row <= covered || below <= 0) continue;
      this.heads.push(row);
      this.places.push(row - hidden);
      this.lengths.push(below);
      hidden += below;
      covered = row + below;
    }
    this.hidden = hidden;
  }

  toRow(visible: number): number {
    const at = bisectLeft(this.places, visible) - 1;
    return at < 0 ? visible : visible - this.places[at] + this.heads[at] + this.lengths[at];
  }

  toVisible(row: number): number {
    const at = bisectLeft(this.heads, row) - 1;
    return at < 0 ? row : this.places[at] + Math.max(0, row - this.heads[at] - this.lengths[at]);
  }
}
