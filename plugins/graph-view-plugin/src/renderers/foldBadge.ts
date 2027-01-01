export function foldLabel(children: number, drawn: number, open: boolean): string | null {
  const hidden = children - drawn;
  if (hidden > 0) return `+${Math.min(hidden, 9999)}`;
  return open && children > 0 ? '−' : null;
}

const SETTLING_MS = [1500, 4000, 9000];

export function whileSettling(area: Pick<EventTarget, 'addEventListener'> | null, fit: () => void): void {
  const timers = SETTLING_MS.map(wait => setTimeout(fit, wait));
  const leaveItBe = () => timers.forEach(clearTimeout);
  area?.addEventListener('wheel', leaveItBe, { once: true, passive: true });
  area?.addEventListener('pointerdown', leaveItBe, { once: true });
}

export function sizeFoldBadges(root: Element, scale: number): void {
  const grow = Math.min(2.2, Math.max(1, 1 / scale));
  for (const badge of root.querySelectorAll('g.fold-badge')) badge.setAttribute('transform', `translate(${badge.getAttribute('data-at')}) scale(${grow})`);
}

export function drawFoldBadge(group: SVGGElement, label: string, radius: number, onToggle: () => void): void {
  const make = (tag: string, attributes: Record<string, string | number>) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  };
  const at = radius * Math.SQRT1_2;
  const width = Math.max(22, label.length * 8 + 10);
  const badge = make('g', { class: 'fold-badge', transform: `translate(${at},${-at})`, 'data-at': `${at},${-at}`, cursor: 'pointer' });
  const title = make('title', {});
  title.textContent = label === '−' ? 'Close this family' : `Open this family: ${label.slice(1)} more`;
  const text = make('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 13, 'font-weight': 700, fill: '#ffffff', 'pointer-events': 'none' });
  text.textContent = label;
  badge.append(title, make('rect', { x: -width / 2, y: -11, width, height: 22, rx: 11, fill: '#2563eb', stroke: '#ffffff', 'stroke-width': 1.5 }), text);
  badge.addEventListener('click', event => {
    event.stopPropagation();
    onToggle();
  });
  badge.addEventListener('dblclick', event => event.stopPropagation());
  group.appendChild(badge);
}
