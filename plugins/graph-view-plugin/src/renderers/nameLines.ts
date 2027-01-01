import { select } from 'd3';

const LETTER = 6;
const BESIDE_BADGE = 31;
const BELOW_BADGE = 16;
const EXPANDER = 28;

const piecesOf = (word: string, letters: number): string[] => {
  if (word.length <= letters) return [word];
  const cut = Math.max(2, letters - 1);
  return [`${word.slice(0, cut)}-`, ...piecesOf(word.slice(cut), letters)];
};

export function linesOfName(name: string, letters: number[]): string[] {
  const least = Math.min(...letters);
  const lines: string[] = [];
  let line = '';
  for (const word of name.split(/[\s_]+/).filter(Boolean).flatMap(part => piecesOf(part, least))) {
    const longer = line ? `${line} ${word}` : word;
    const room = letters[lines.length];
    if (!line || longer.length <= room) line = longer;
    else if (lines.length === letters.length - 1) return [...lines, `${line.slice(0, Math.max(1, room - 2))}..`];
    else {
      lines.push(line);
      line = word;
    }
  }
  return line ? [...lines, line] : [name];
}

export function writeOnCard(text: SVGTextElement, name: string, width: number): void {
  const starts = [BESIDE_BADGE, BELOW_BADGE];
  const lines = linesOfName(name, starts.map(start => Math.floor((width - start - EXPANDER) / LETTER)));
  const box = select(text).text(null).attr('dx', null).attr('dy', null);
  lines.forEach((line, i) => box.append('tspan').attr('x', starts[i] - width / 2).attr('y', i === 0 ? -4 : 11).text(line));
}

export function fitInCircle(text: SVGTextElement): void {
  const circle = text.parentElement?.querySelector(':scope > circle.node-shape');
  if (!circle) return;
  const radius = Number(circle.getAttribute('r'));
  const { x, y, width, height } = text.getBBox();
  const reach = Math.hypot(Math.max(-x, x + width), Math.max(-y, y + height));
  if (!reach) return;
  const room = (radius / reach).toFixed(3);
  text.setAttribute('data-room', room);
  if (reach > radius) text.setAttribute('transform', `scale(${room})`);
}
