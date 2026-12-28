import type { OutlineRow } from './outlineApi';

const MOST_LINES = 6;
const SHARE_OF_THE_SCREEN = 0.4;

export const mostPins = (height: number): number => Math.min(MOST_LINES, Math.floor(height * SHARE_OF_THE_SCREEN));

export const covered = (depth: number, height: number): number => Math.min(depth, mostPins(height));

export const isInView = (at: number, depth: number, top: number, height: number): boolean =>
  at >= top + covered(depth, height) && at + 1 <= top + height;

export const topToShow = (at: number, depth: number, height: number, where = 0.35): number =>
  at - Math.max(covered(depth, height), height * where);

export interface Pins {
  first: OutlineRow[];
  hidden: OutlineRow[];
  last: OutlineRow[];
  under?: OutlineRow;
}

const NO_PINS: Pins = { first: [], hidden: [], last: [] };

function shortened(chain: OutlineRow[], most: number): Pins {
  if (chain.length <= most) return { first: chain, hidden: [], last: [] };
  const last = Math.ceil((most - 1) / 2);
  const first = Math.max(0, most - 1 - last);
  return { first: chain.slice(0, first), hidden: chain.slice(first, chain.length - last), last: chain.slice(chain.length - last) };
}

export function pinsFor(
  top: number,
  visible: number,
  most: number,
  rowAt: (at: number) => OutlineRow | undefined,
  parentsOf: (row: OutlineRow) => OutlineRow[]
): Pins {
  let before: OutlineRow[] = [];
  for (let lines = 0; lines <= most; lines++) {
    const under = rowAt(Math.min(visible - 1, Math.floor(top + lines + 0.5)));
    if (!under) return NO_PINS;
    const parents = parentsOf(under);
    const needed = Math.min(parents.length, most);
    if (needed === lines) return { ...shortened(parents, most), under };
    if (needed < lines) return { ...shortened(lines === most ? before : before.slice(0, lines), most), under };
    before = parents;
  }
  return NO_PINS;
}

export function linesOf(row: OutlineRow, parents: OutlineRow[]): string {
  const known = parents.map((parent, i) => ((parents[i + 1] ?? row).ordinal < parent.direct ? '1' : '0')).join('');
  return known.padStart(row.depth, '0');
}
