import { NORMAL_ROW } from './outlineStore';

const LEFT = 20;
const STEP = 26;
const SMALLEST_STEP = 12;
const SHARE_FOR_LEVELS = 0.45;
const SHARE_FOR_A_NAME = 0.55;
const LETTER = 7;

export interface Grid { step: number; levels: number; height: number; zoom: number; letters: number; across: number }

export function gridFor(width: number, maxDepth: number, rowHeight: number): Grid {
  const zoom = rowHeight / NORMAL_ROW;
  const room = Math.max(0, width * SHARE_FOR_LEVELS - LEFT);
  const step = Math.max(SMALLEST_STEP, Math.min(STEP * zoom, Math.floor(room / Math.max(1, maxDepth))));
  return {
    step, zoom, height: rowHeight,
    levels: Math.max(3, Math.floor(room / step)),
    letters: Math.floor((width * SHARE_FOR_A_NAME) / (LETTER * zoom)),
    across: Math.floor(width / (LETTER * zoom))
  };
}

export const columnOf = ({ step, levels }: Grid, depth: number): number => LEFT + Math.min(depth, levels) * step;

const crisp = (value: number): number => Math.round(value) + 0.5;

export const lettersAfter = (grid: Grid, depth: number): number => grid.across - Math.ceil(columnOf(grid, depth) / (LETTER * grid.zoom));

export function treePath(grid: Grid, depth: number, lines: string, radius: number, open: boolean): string {
  const { height, levels } = grid;
  const middle = crisp(height / 2);
  const own = crisp(columnOf(grid, depth));
  const parts: string[] = [];
  for (let column = 0; column < Math.min(depth, levels); column++) {
    const x = crisp(columnOf(grid, column));
    const isParent = column === depth - 1;
    if (lines[column] === '1') parts.push(`M${x} 0V${height}`);
    else if (isParent) parts.push(`M${x} 0V${middle}`);
    if (isParent) parts.push(`M${x} ${middle}H${own - radius - 1}`);
  }
  if (depth > levels) parts.push(`M${own} 0V${middle - radius}`);
  if (open) parts.push(`M${own} ${middle + radius}V${height}`);
  return parts.join('');
}
