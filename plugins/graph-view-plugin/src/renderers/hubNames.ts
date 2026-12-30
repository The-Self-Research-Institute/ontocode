export const READABLE_RADIUS_PX = 15;
const MOST_NAMES = 80;
const FONT_PX = 12;
const CHAR_PX = 6.6;
const BESIDE_PX = 4;
const LONGEST = 24;
const BAND_PX = 40;

interface Placed { x?: number; y?: number; label?: string }
export interface Seen { x: number; y: number; k: number; width: number; height: number }
export interface HubName { x: number; y: number; text: string; size: number; of: unknown }

const shorten = (label: string): string => label.length > LONGEST ? `${label.slice(0, LONGEST - 1)}…` : label;

function coveredSpots<T extends Placed>(circles: T[], radiusOf: (circle: T) => number, seen: Seen) {
  const bands = new Map<number, Array<{ x: number; y: number; r: number }>>();
  for (const circle of circles) {
    if (!Number.isFinite(circle.x) || !Number.isFinite(circle.y)) continue;
    const spot = { x: circle.x! * seen.k + seen.x, y: circle.y! * seen.k + seen.y, r: radiusOf(circle) * seen.k };
    if (spot.x + spot.r < 0 || spot.x - spot.r > seen.width + LONGEST * CHAR_PX || spot.y + spot.r < -FONT_PX || spot.y - spot.r > seen.height + FONT_PX) continue;
    for (let band = Math.floor((spot.y - spot.r) / BAND_PX); band <= Math.floor((spot.y + spot.r) / BAND_PX); band++) {
      const here = bands.get(band);
      if (here) here.push(spot);
      else bands.set(band, [spot]);
    }
  }
  return (left: number, right: number, y: number): boolean => {
    const top = y - FONT_PX / 2;
    const bottom = y + FONT_PX / 2;
    for (let band = Math.floor(top / BAND_PX); band <= Math.floor(bottom / BAND_PX); band++) {
      if (bands.get(band)?.some(s => Math.hypot(s.x - Math.max(left, Math.min(right, s.x)), s.y - Math.max(top, Math.min(bottom, s.y))) < s.r)) return true;
    }
    return false;
  };
}

export function pickHubNames<T extends Placed>(circles: T[], radiusOf: (circle: T) => number, seen: Seen, all: T[] = circles): HubName[] {
  if (seen.k <= 0) return [];
  const bySize = circles
    .filter(c => c.label && Number.isFinite(c.x) && Number.isFinite(c.y) && radiusOf(c) * seen.k < READABLE_RADIUS_PX)
    .sort((a, b) => radiusOf(b) - radiusOf(a));
  const taken: Array<{ left: number; right: number; y: number }> = [];
  const names: HubName[] = [];
  const covered = coveredSpots(all, radiusOf, seen);
  for (const circle of bySize) {
    if (names.length === MOST_NAMES) break;
    const text = shorten(circle.label!);
    const beside = radiusOf(circle) + BESIDE_PX / seen.k;
    const left = (circle.x! + beside) * seen.k + seen.x;
    const right = left + text.length * CHAR_PX;
    const y = circle.y! * seen.k + seen.y;
    if (right < 0 || left > seen.width || y < 0 || y > seen.height) continue;
    if (taken.some(t => Math.abs(t.y - y) < FONT_PX + 6 && left < t.right + 8 && t.left < right + 8)) continue;
    if (covered(left, right, y)) continue;
    taken.push({ left, right, y });
    names.push({ x: circle.x! + beside, y: circle.y!, text, size: FONT_PX / seen.k, of: circle });
  }
  return names;
}

type Styled = { style: { opacity: string } };
const strength = (element: Styled | null): number => Number(element?.style.opacity || 1);

export function litOnly<T>(circles: T[], drawn: Iterable<Styled & { __data__?: unknown; querySelector(selector: string): Styled | null }>): T[] {
  const faded = new Set<unknown>();
  for (const group of drawn) {
    if (strength(group) * strength(group.querySelector('.node-shape')) < 1) faded.add(group.__data__);
  }
  return faded.size ? circles.filter(circle => !faded.has(circle)) : circles;
}

export function drawHubNames(layer: SVGGElement, names: HubName[], ink: string, halo: string): HubName[] {
  layer.replaceChildren(...names.map(name => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    const set = (key: string, value: string | number) => text.setAttribute(key, String(value));
    set('class', 'hub-name');
    set('x', name.x);
    set('y', name.y);
    set('dominant-baseline', 'middle');
    set('font-size', name.size);
    set('fill', ink);
    set('stroke', halo);
    set('stroke-width', name.size * 0.25);
    set('paint-order', 'stroke');
    set('pointer-events', 'none');
    text.textContent = name.text;
    return text;
  }));
  return names;
}

export function hideInnerNames(drawing: Element, names: HubName[]): void {
  const outside = new Set(names.map(name => name.of));
  for (const group of Array.from(drawing.querySelectorAll<SVGGElement & { __data__?: unknown }>('g.node'))) {
    const hidden = outside.has(group.__data__);
    for (const inner of Array.from(group.querySelectorAll<SVGTextElement>('text.node-label-text'))) inner.style.visibility = hidden ? 'hidden' : '';
  }
}
