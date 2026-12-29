import { bisectLeft } from 'd3';
import type { OutlineMatches } from './outlineApi';

const isIn = (rows: number[], row: number): boolean => rows[bisectLeft(rows, row)] === row;

const others = ({ rows, first = [] }: OutlineMatches): number => rows.length - first.filter(row => isIn(rows, row)).length;

export const countOf = (found: OutlineMatches): number => (found.first?.length ?? 0) + others(found);

export function placeOf(found: OutlineMatches, row: number): number {
  const { rows, first = [] } = found;
  const best = first.indexOf(row);
  if (best >= 0) return best;
  if (!isIn(rows, row)) return -1;
  return first.length + bisectLeft(rows, row) - first.filter(other => other < row).length;
}

export function rowOf(found: OutlineMatches, match: number): number {
  const { rows, first = [] } = found;
  const total = countOf(found);
  const at = ((match % total) + total) % total;
  if (at < first.length) return first[at];
  let row = at - first.length;
  for (const skipped of [...first].sort((a, b) => a - b)) {
    if (rows[row] >= skipped && isIn(rows, skipped)) row++;
  }
  return rows[row];
}

export function nextFrom(found: OutlineMatches, row: number, by: 1 | -1): number {
  const next = found.rows[bisectLeft(found.rows, row) - (by > 0 ? 0 : 1)];
  if (next !== undefined) return placeOf(found, next);
  return by > 0 ? 0 : -1;
}

export function reasonFor(found: OutlineMatches, match: number, label: string | undefined, typed: string): string | null {
  if (found.matches === 0) {
    return found.namesLeftOut
      ? 'This file is too large to search all of its other names (synonyms). Try the main name or a part of it.'
      : 'Check the spelling, or try one word of the name.';
  }
  const isOne = countOf(found) === 1;
  const how = found.by === 'words' ? `No name contains “${typed}”. ${isOne ? 'This one has' : 'These have'} all of its words.`
    : found.by === 'spelling' ? `No name contains “${typed}”. ${isOne ? 'This one is' : 'These are'} spelled almost like it.` : null;
  const called = found.called?.[Math.max(0, match)];
  const other = !called || match >= countOf(found) ? null
    : match >= 0 && label ? `“${called}” is another name of “${label}”.` : `“${called}” is another name of a class in this list. Press Enter to go to it.`;
  return [how, other].filter(Boolean).join(' ') || null;
}
