import { count } from '../services/graphLoad';
import type { OutlineTop } from './outlineApi';
import { FONT, type OutlineColors } from './outlineStyles';
import type { OutlineShape } from './shape';

const LEFT = 12;
const TOP = 6;
const MOST_NAMES = 30;
const BRANCH_WITH_A_LINE = 60;
const NEAR_A_DOT = 4;

export interface Sheet {
  total: number;
  columns: number;
  perColumn: number;
  rowHeight: number;
  columnWidth: number;
  indent: number;
  width: number;
  height: number;
}

export interface Seen { first: number; last: number }

export function sheetOf(total: number, maxDepth: number, width: number, height: number): Sheet {
  const tall = Math.max(1, height - 2 * TOP);
  const columns = Math.max(1, Math.ceil(total / tall));
  const perColumn = Math.ceil(total / columns);
  const columnWidth = (width - 2 * LEFT) / columns;
  return {
    total, columns, perColumn, columnWidth, width, height,
    rowHeight: Math.min(4, tall / perColumn),
    indent: Math.max(0.4, Math.min(3, (columnWidth - 9) / (maxDepth + 1)))
  };
}

export function placeOnSheet(sheet: Sheet, row: number): { x: number; y: number; column: number } {
  const column = Math.floor(row / sheet.perColumn);
  return { column, x: LEFT + column * sheet.columnWidth, y: TOP + (row % sheet.perColumn) * sheet.rowHeight };
}

export function rowOnSheet(sheet: Sheet, x: number, y: number): number {
  const column = Math.floor((x - LEFT) / sheet.columnWidth);
  const inside = Math.floor((y - TOP) / sheet.rowHeight);
  if (column < 0 || column >= sheet.columns || inside < 0 || inside >= sheet.perColumn) return -1;
  const row = column * sheet.perColumn + inside;
  return row < sheet.total ? row : -1;
}

export function markOnSheet(sheet: Sheet, row: number, depth: number, letters: number): { x: number; y: number; wide: number } {
  const { x, y } = placeOnSheet(sheet, row);
  const least = Math.min(2, sheet.columnWidth * 0.75);
  const inset = Math.min(2 + depth * sheet.indent, sheet.columnWidth - least);
  return { x: x + inset, y, wide: Math.max(least, Math.min(sheet.columnWidth - 3 - inset, 3 + letters * 0.35)) };
}

export function dotOnSheet(sheet: Sheet, row: number): { x: number; y: number } {
  const { x, y } = placeOnSheet(sheet, row);
  return { x: x + Math.min(4, sheet.columnWidth / 2), y: y + sheet.rowHeight / 2 };
}

export function rowUnder(sheet: Sheet, x: number, y: number, found: number[]): number {
  let nearest = -1;
  let least = NEAR_A_DOT;
  for (const row of found) {
    const dot = dotOnSheet(sheet, row);
    const away = Math.hypot(dot.x - x, dot.y - y);
    if (away >= least) continue;
    least = away;
    nearest = row;
  }
  return nearest >= 0 ? nearest : rowOnSheet(sheet, x, y);
}

export function penFor(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const sharp = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * sharp);
  canvas.height = Math.round(height * sharp);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const pen = canvas.getContext('2d');
  pen?.scale(sharp, sharp);
  return pen;
}

function drawRows(pen: CanvasRenderingContext2D, shape: OutlineShape, sheet: Sheet, colors: OutlineColors): void {
  const thick = Math.max(1, sheet.rowHeight - (sheet.rowHeight >= 3 ? 1 : 0));
  let branch = -1;
  for (let row = 0; row < shape.rows; row++) {
    if (shape.depth[row] === 1) branch++;
    const { x, y, wide } = markOnSheet(sheet, row, shape.depth[row], shape.nameLength(row));
    pen.fillStyle = row === 0 ? colors.thing : shape.isCopy(row) ? colors.second : branch % 2 === 0 ? colors.blue : colors.grey;
    pen.fillRect(x, y, wide, thick);
  }
}

function drawBranches(pen: CanvasRenderingContext2D, shape: OutlineShape, sheet: Sheet, colors: OutlineColors): void {
  const bottom = TOP + sheet.perColumn * sheet.rowHeight;
  pen.fillStyle = colors.branch;
  for (let row = 1; row < shape.rows; row++) {
    if (shape.below[row] < BRANCH_WITH_A_LINE) continue;
    const start = placeOnSheet(sheet, row);
    const end = placeOnSheet(sheet, row + shape.below[row]);
    for (let column = start.column; column <= end.column; column++) {
      const from = column === start.column ? start.y : TOP;
      const to = column === end.column ? end.y + sheet.rowHeight : bottom;
      pen.fillRect(LEFT + column * sheet.columnWidth + Math.min(shape.depth[row] * sheet.indent, sheet.columnWidth - 1), from, 1, to - from);
    }
  }
}

function drawNames(pen: CanvasRenderingContext2D, tops: OutlineTop[], sheet: Sheet, colors: OutlineColors): void {
  const placed: Array<{ x: number; y: number; wide: number }> = [];
  pen.font = `600 11px ${FONT}`;
  pen.textBaseline = 'middle';
  for (const top of [...tops].sort((a, b) => b.rows - a.rows)) {
    if (placed.length >= MOST_NAMES) return;
    const at = placeOnSheet(sheet, top.row);
    const text = top.count < 0 ? top.label : `${top.label} · ${count(top.count)}`;
    const wide = Math.min(260, pen.measureText(text).width + 12);
    const x = Math.max(2, Math.min(at.x + 1, sheet.width - wide - 4));
    const y = Math.min(at.y, sheet.height - 22);
    if (placed.some(other => x < other.x + other.wide + 4 && x + wide + 4 > other.x && Math.abs(y - other.y) < 20)) continue;
    placed.push({ x, y, wide });
    label(pen, text, x, y, wide, colors.paper, colors.ink, colors.faint);
  }
}

function label(pen: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, paper: string, ink: string, edge: string): void {
  pen.fillStyle = paper;
  pen.strokeStyle = edge;
  pen.lineWidth = 1;
  pen.beginPath();
  pen.roundRect(x, y, wide, 18, 5);
  pen.fill();
  pen.stroke();
  pen.fillStyle = ink;
  pen.fillText(text, x + 6, y + 9.5, wide - 12);
}

export function drawSheet(pen: CanvasRenderingContext2D, shape: OutlineShape, tops: OutlineTop[], sheet: Sheet, colors: OutlineColors): void {
  pen.fillStyle = colors.empty;
  for (let column = 1; column < sheet.columns; column++) {
    pen.fillRect(Math.round(LEFT + column * sheet.columnWidth) - 1, TOP, 1, sheet.perColumn * sheet.rowHeight);
  }
  drawRows(pen, shape, sheet, colors);
  drawBranches(pen, shape, sheet, colors);
  drawNames(pen, tops, sheet, colors);
}

export function drawMarks(pen: CanvasRenderingContext2D, sheet: Sheet, seen: Seen, found: number[], selected: number, colors: OutlineColors): void {
  const ring = (row: number, radius: number) => {
    const at = dotOnSheet(sheet, row);
    pen.beginPath();
    pen.arc(at.x, at.y, radius, 0, Math.PI * 2);
  };
  pen.fillStyle = '#dc2626';
  for (const row of found) {
    ring(row, 2.5);
    pen.fill();
  }
  const start = placeOnSheet(sheet, seen.first);
  const end = placeOnSheet(sheet, seen.last);
  const wide = Math.max(10, sheet.columnWidth);
  const tall = Math.max(12, start.column === end.column ? end.y - start.y : TOP + sheet.perColumn * sheet.rowHeight - start.y);
  pen.strokeStyle = colors.ink;
  pen.lineWidth = 2;
  pen.strokeRect(start.x, start.y - 2, wide, tall + 4);
  pen.font = `600 11px ${FONT}`;
  pen.textBaseline = 'middle';
  const text = 'you are here';
  const room = pen.measureText(text).width + 12;
  label(pen, text, Math.min(start.x + wide + 4, sheet.width - room - 2), Math.min(sheet.height - 20, start.y + tall + 6), room, colors.ink, colors.paper, colors.ink);
  if (selected <= 0) return;
  pen.strokeStyle = colors.here;
  ring(selected, 6);
  pen.stroke();
}

export function drawStrip(pen: CanvasRenderingContext2D, shape: OutlineShape, tops: OutlineTop[], maxDepth: number, width: number, height: number, colors: OutlineColors): void {
  const step = Math.min(5, 62 / (maxDepth + 1));
  let branch = -1;
  let counted = 0;
  for (let y = 0; y < height; y++) {
    const from = Math.floor((y * shape.rows) / height);
    const to = Math.max(from + 1, Math.floor(((y + 1) * shape.rows) / height));
    for (; counted <= from; counted++) if (shape.depth[counted] === 1) branch++;
    let low = Infinity;
    let high = 0;
    let second = 0;
    for (let row = from; row < to; row++) {
      low = Math.min(low, shape.depth[row]);
      high = Math.max(high, shape.depth[row]);
      if (shape.isCopy(row)) second++;
    }
    pen.fillStyle = Math.max(0, branch) % 2 === 0 ? colors.blue : colors.grey;
    pen.globalAlpha = 0.45;
    pen.fillRect(6 + low * step, y, (high - low) * step + 4, 1);
    pen.globalAlpha = 1;
    pen.fillRect(6 + low * step, y, 4, 1);
    if (second > (to - from) * 0.12) {
      pen.fillStyle = colors.second;
      pen.fillRect(1, y, 3, 1);
    }
  }
  pen.font = `11px ${FONT}`;
  pen.textBaseline = 'top';
  let free = 0;
  for (const top of tops) {
    const y = Math.round((top.row * height) / shape.rows);
    if ((top.rows * height) / shape.rows < 13 || y < free) continue;
    free = y + 14;
    pen.fillStyle = colors.faint;
    pen.fillRect(4, y, width - 4, 1);
    let text = top.label;
    while (pen.measureText(text).width > width - 82 && text.length > 4) text = `${text.slice(0, -2)}…`;
    pen.fillStyle = colors.paper;
    pen.globalAlpha = 0.9;
    pen.fillRect(74, y + 1, pen.measureText(text).width + 6, 13);
    pen.globalAlpha = 1;
    pen.fillStyle = colors.soft;
    pen.fillText(text, 77, y + 2);
  }
}
