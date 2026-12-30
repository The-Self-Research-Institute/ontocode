export interface Circle {
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

const BUSY_LINKS = 20;
const GAP = 12;
const PASSES = 120;
const CROWD = 40;
const ROOMY_GAP = 90;

export const gapFor = (circles: number, spacing: 'fit' | 'spread'): number => (spacing === 'spread' && circles > CROWD ? ROOMY_GAP : GAP);

export function vowlClassSize(links: number, nodeSize: number): number {
  return Math.round(nodeSize * (1.6 + 1.3 * Math.min(1, Math.sqrt(links / BUSY_LINKS))));
}

const shift = (circle: Circle, dx: number, dy: number): void => {
  circle.x! += dx;
  circle.y! += dy;
  if (circle.fx != null) {
    circle.fx += dx;
    circle.fy! += dy;
  }
};

export function separateCircles<T extends Circle>(circles: T[], radiusOf: (circle: T) => number, passes = PASSES, gap = GAP): void {
  const placed = circles.filter(c => Number.isFinite(c.x) && Number.isFinite(c.y));
  if (placed.length < 2) return;
  const radius = new Map(placed.map(c => [c, radiusOf(c) + gap / 2]));
  const cell = 2 * Math.max(...radius.values());
  const keyOf = (column: number, row: number) => `${column}:${row}`;
  for (let pass = 0; pass < passes; pass++) {
    const grid = new Map<string, T[]>();
    let moved = false;
    for (const circle of placed) {
      const column = Math.floor(circle.x! / cell);
      const row = Math.floor(circle.y! / cell);
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          for (const other of grid.get(keyOf(column + dc, row + dr)) ?? []) {
            const apart = radius.get(circle)! + radius.get(other)!;
            const dx = circle.x! - other.x!;
            const dy = circle.y! - other.y!;
            const distance = Math.hypot(dx, dy);
            if (distance >= apart - 0.5) continue;
            const angle = distance ? Math.atan2(dy, dx) : pass + column + row;
            const ux = Math.cos(angle);
            const uy = Math.sin(angle);
            const circleHeld = circle.fx != null && other.fx == null;
            const otherHeld = other.fx != null && circle.fx == null;
            const share = circleHeld ? 0 : otherHeld ? 1 : 0.5;
            const push = apart - distance;
            shift(circle, ux * push * share, uy * push * share);
            shift(other, -ux * push * (1 - share), -uy * push * (1 - share));
            moved = true;
          }
        }
      }
      const key = keyOf(Math.floor(circle.x! / cell), Math.floor(circle.y! / cell));
      const here = grid.get(key);
      if (here) here.push(circle);
      else grid.set(key, [circle]);
    }
    if (!moved) return;
  }
}
