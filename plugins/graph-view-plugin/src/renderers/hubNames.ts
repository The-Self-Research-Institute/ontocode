export const READABLE_RADIUS_PX = 15;
const MOST_NAMES = 80;
const FONT_PX = 12;
const CHAR_PX = 6.6;
const BESIDE_PX = 4;
const LONGEST = 40;

interface Placed { x?: number; y?: number; label?: string }
export interface Seen { x: number; y: number; k: number; width: number; height: number }
export interface HubName { x: number; y: number; text: string; size: number }

const shorten = (label: string): string => label.length > LONGEST ? `${label.slice(0, LONGEST - 1)}…` : label;

export function pickHubNames<T extends Placed>(circles: T[], radiusOf: (circle: T) => number, seen: Seen): HubName[] {
  if (seen.k <= 0) return [];
  const bySize = circles
    .filter(c => c.label && Number.isFinite(c.x) && Number.isFinite(c.y) && radiusOf(c) * seen.k < READABLE_RADIUS_PX)
    .sort((a, b) => radiusOf(b) - radiusOf(a));
  const taken: Array<{ left: number; right: number; y: number }> = [];
  const names: HubName[] = [];
  for (const circle of bySize) {
    if (names.length === MOST_NAMES) break;
    const text = shorten(circle.label!);
    const beside = radiusOf(circle) + BESIDE_PX / seen.k;
    const left = (circle.x! + beside) * seen.k + seen.x;
    const right = left + text.length * CHAR_PX;
    const y = circle.y! * seen.k + seen.y;
    if (right < 0 || left > seen.width || y < 0 || y > seen.height) continue;
    if (taken.some(t => Math.abs(t.y - y) < FONT_PX + 6 && left < t.right + 8 && t.left < right + 8)) continue;
    taken.push({ left, right, y });
    names.push({ x: circle.x! + beside, y: circle.y!, text, size: FONT_PX / seen.k });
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

export function drawHubNames(layer: SVGGElement, names: HubName[], ink: string, halo: string): void {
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
}
