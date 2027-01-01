import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { nodeAccent } from '../../plugins/graph-view-plugin/src/utils/nodePalette';
import type { OntologyEdge, OntologyNode } from '../../plugins/graph-view-plugin/src/types';

const WORDS: Record<string, string> = {
  subClassOf: 'kind of',
  instanceOf: 'is a',
  equivalentClass: 'same members',
  disjointWith: 'cannot overlap',
};
const CHARACTER = 7.4;
const HEIGHT = 34;
const COLUMN_GAP = 110;
const ROW_GAP = 72;
const STACK_GAP = 52;
const MARGIN = 12;
const BELOW = 46;
const LONGEST_NAME = 26;
const MOST_BESIDE = 6;
const SMALLEST = 0.4;
const LARGEST = 3;
const ZOOM_STEP = 1.25;

const ZOOM_BUTTON: CSSProperties = {
  minWidth: 26,
  height: 24,
  padding: '0 7px',
  cursor: 'pointer',
  fontSize: 13,
  color: 'var(--text-primary)',
  background: 'var(--vscode-editorWidget-background, var(--bg))',
  border: '1px solid var(--border)',
  borderRadius: 3,
};

const ERROR = 'var(--vscode-errorForeground, #f48771)';
const FOCUS = 'var(--vscode-focusBorder, #3794ff)';
const FACE = 'var(--vscode-editorWidget-background, var(--bg))';

export interface DrawnEdge extends OntologyEdge {
  reason?: { id: string; index: number };
}

interface Box {
  node: OntologyNode;
  name: string;
  x: number;
  y: number;
  width: number;
}

const isKind = (edge: OntologyEdge): boolean => edge.type === 'subClassOf' || edge.type === 'instanceOf';

function levelsOf(nodes: OntologyNode[], edges: OntologyEdge[]): Map<string, number> {
  const level = new Map(nodes.map(node => [node.id, 0]));
  for (let round = 0; round < nodes.length; round++) {
    for (const edge of edges) {
      const from = level.get(edge.from) ?? 0;
      const to = level.get(edge.to) ?? 0;
      if (isKind(edge) && to < from + 1 && from + 1 < nodes.length) { level.set(edge.to, from + 1); }
      if (!isKind(edge) && from !== to) {
        level.set(edge.from, Math.max(from, to));
        level.set(edge.to, Math.max(from, to));
      }
    }
  }
  for (const node of nodes) {
    const kinds = edges.filter(isKind);
    const parents = kinds.filter(edge => edge.from === node.id).map(edge => level.get(edge.to) ?? 0);
    const alone = edges.every(edge => (isKind(edge) ? edge.to !== node.id : edge.from !== node.id && edge.to !== node.id));
    if (parents.length && alone) { level.set(node.id, Math.min(...parents) - 1); }
  }
  return level;
}

function boxOf(node: OntologyNode): Box {
  const label = node.label || node.id;
  const name = label.length > LONGEST_NAME ? label.slice(0, LONGEST_NAME) + '…' : label;
  return { node, name, x: 0, y: 0, width: Math.max(78, name.length * CHARACTER + 30) };
}

function inColumns(used: Box[][]): { boxes: Map<string, Box>; width: number; height: number } {
  const tallest = Math.max(1, ...used.map(column => column.length));
  const boxes = new Map<string, Box>();
  let left = MARGIN;
  for (const column of used) {
    const width = Math.max(...column.map(box => box.width));
    const top = MARGIN + HEIGHT / 2 + (tallest - column.length) * STACK_GAP / 2;
    column.forEach((box, row) => boxes.set(box.node.id, { ...box, width, x: left + width / 2, y: top + row * STACK_GAP }));
    left += width + COLUMN_GAP;
  }
  return { boxes, width: left - COLUMN_GAP + MARGIN, height: MARGIN * 2 + HEIGHT + (tallest - 1) * STACK_GAP + BELOW };
}

function inRows(rows: Box[][]): { boxes: Map<string, Box>; width: number; height: number } {
  const used = rows.filter(row => row.length);
  const widthOf = (row: Box[]) => row.reduce((sum, box) => sum + box.width, 0) + (row.length - 1) * COLUMN_GAP;
  const width = Math.max(300, ...used.map(widthOf)) + MARGIN * 2;
  const boxes = new Map<string, Box>();
  used.forEach((row, level) => {
    let left = (width - widthOf(row)) / 2;
    for (const box of row) {
      boxes.set(box.node.id, { ...box, x: left + box.width / 2, y: MARGIN + HEIGHT / 2 + level * ROW_GAP });
      left += box.width + COLUMN_GAP;
    }
  });
  return { boxes, width, height: MARGIN * 2 + HEIGHT + (used.length - 1) * ROW_GAP + BELOW };
}

function sideBySide(nodes: OntologyNode[], edges: OntologyEdge[], level: Map<string, number>) {
  const column = new Map(nodes.map(node => [node.id, level.get(node.id)! * 2]));
  const chained = new Set(edges.filter(isKind).flatMap(edge => [edge.from, edge.to]));
  for (const edge of edges) {
    if (isKind(edge) || column.get(edge.from) !== column.get(edge.to)) { continue; }
    const partner = chained.has(edge.from) && !chained.has(edge.to) ? edge.to : chained.has(edge.to) && !chained.has(edge.from) ? edge.from : edge.from;
    column.set(partner, column.get(partner)! + 1);
  }
  return inColumns([...new Set(column.values())].sort((a, b) => a - b)
    .map(value => nodes.filter(node => column.get(node.id) === value).map(boxOf)));
}

export function statementLayout(nodes: OntologyNode[], edges: OntologyEdge[], wide = false) {
  const level = levelsOf(nodes, edges);
  if (wide) { return sideBySide(nodes, edges, level); }
  const paired = new Set(edges.filter(edge => !isKind(edge)).flatMap(edge => [edge.from, edge.to]));
  const rows = [...new Set(level.values())].sort((a, b) => a - b).map(value => nodes
    .filter(node => level.get(node.id) === value)
    .sort((a, b) => Number(paired.has(b.id)) - Number(paired.has(a.id)))
    .map(boxOf));
  return inRows(rows);
}

export function around(nodes: OntologyNode[], edges: OntologyEdge[], focus: string, wide = false) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const above: string[] = [];
  const below: string[] = [];
  const beside: string[] = [];
  const seen = new Set([focus]);
  let more = 0;
  for (const edge of edges) {
    if (edge.from !== focus && edge.to !== focus) { continue; }
    const other = edge.from === focus ? edge.to : edge.from;
    if (seen.has(other) || !byId.has(other)) { continue; }
    seen.add(other);
    const list = !isKind(edge) ? beside : edge.from === focus ? above : below;
    if (list.length < MOST_BESIDE) { list.push(other); } else { more++; }
  }
  const drawn = new Set([focus, ...above, ...below, ...beside]);
  const boxes = (ids: string[]) => ids.flatMap(id => (byId.has(id) ? [boxOf(byId.get(id)!)] : []));
  return {
    layout: wide
      ? inColumns([boxes(below), boxes([focus, ...beside]), boxes(above)].filter(column => column.length))
      : inRows([boxes(above), boxes([focus, ...beside]), boxes(below)]),
    edges: edges.filter(edge => (edge.from === focus || edge.to === focus) && drawn.has(edge.from) && drawn.has(edge.to)),
    more,
  };
}

function lineBetween(from: Box, to: Box, apart: boolean, sideways: boolean): { path: string; x: number; y: number } {
  if (from.y === to.y) {
    const [left, right] = from.x < to.x ? [from, to] : [to, from];
    if (apart) {
      const low = left.y + HEIGHT / 2 + BELOW;
      return {
        path: `M${left.x} ${left.y + HEIGHT / 2}C${left.x} ${low} ${right.x} ${low} ${right.x} ${right.y + HEIGHT / 2}`,
        x: (left.x + right.x) / 2,
        y: left.y + HEIGHT / 2 + BELOW * 0.75,
      };
    }
    const side = from.x < to.x ? 1 : -1;
    const [x1, x2] = [from.x + side * from.width / 2, to.x - side * to.width / 2];
    return { path: `M${x1} ${from.y}L${x2} ${to.y}`, x: (x1 + x2) / 2, y: from.y };
  }
  if (sideways && from.x !== to.x) {
    const side = from.x < to.x ? 1 : -1;
    const [x1, x2] = [from.x + side * from.width / 2, to.x - side * to.width / 2];
    return { path: `M${x1} ${from.y}L${x2} ${to.y}`, x: (x1 + x2) / 2, y: (from.y + to.y) / 2 };
  }
  const down = from.y < to.y ? 1 : -1;
  const [y1, y2] = [from.y + down * HEIGHT / 2, to.y - down * HEIGHT / 2];
  return { path: `M${from.x} ${y1}L${to.x} ${y2}`, x: (from.x + to.x) / 2, y: (y1 + y2) / 2 };
}

const activate = (run: () => void) => ({
  role: 'button',
  tabIndex: 0,
  style: { cursor: 'pointer' },
  onClick: run,
  onKeyDown: (event: { key: string; preventDefault(): void }) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      run();
    }
  },
});

export function Drawing({ layout, sideways, edges, focus, conflicts, looked, label, onSelect, onEdge }: {
  layout: { boxes: Map<string, Box>; width: number; height: number };
  sideways: boolean;
  edges: DrawnEdge[];
  focus: string | null;
  conflicts: boolean;
  looked?: string | null;
  label: string;
  onSelect: (node: OntologyNode) => void;
  onEdge?: (edge: DrawnEdge) => void;
}) {
  const { boxes, width, height } = layout;
  const clashing = new Set(conflicts ? edges.filter(edge => edge.type === 'disjointWith').flatMap(edge => [edge.from, edge.to]) : []);
  const [zoom, setZoom] = useState<number | null>(null);
  const picture = useRef<SVGSVGElement>(null);
  const zoomBy = (factor: number) => {
    const shown = picture.current?.getBoundingClientRect();
    const now = zoom ?? (Math.min((shown?.width ?? 0) / width, (shown?.height ?? 0) / height, 1) || 1);
    setZoom(Math.min(LARGEST, Math.max(SMALLEST, now * factor)));
  };
  const size: CSSProperties = zoom === null
    ? { width: '100%', height: '100%', maxWidth: width, maxHeight: height }
    : { width: width * zoom, height: height * zoom, flex: 'none' };
  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0 }}>
    <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'auto' }}
      onWheel={event => { if (event.ctrlKey) { zoomBy(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP); } }}>
    <svg ref={picture} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label={label}
      style={{ ...size, margin: 'auto', display: 'block' }}>
      <style>{'g[role=button]{outline:none}g[role=button]:focus-visible rect{stroke:var(--vscode-focusBorder,#3794ff);stroke-width:2.6px}'}</style>
      <defs>
        {[['arrow', 'var(--text-secondary)'], ['arrow-looked', FOCUS]].map(([id, colour]) => (
          <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0,1 L10,5 L0,9 z" fill={colour} />
          </marker>
        ))}
      </defs>
      {edges.map(edge => {
        const from = boxes.get(edge.from);
        const to = boxes.get(edge.to);
        if (!from || !to) { return null; }
        const apart = edge.type === 'disjointWith';
        const marked = edge.id === looked;
        const { path, x, y } = lineBetween(from, to, apart, sideways);
        const colour = marked ? FOCUS : apart && conflicts ? ERROR : 'var(--text-secondary)';
        const word = WORDS[edge.type] ?? edge.type;
        const across = word.length * 6.6 + 14;
        return (
          <g key={edge.id} data-edge={edge.id} {...(onEdge && edge.reason ? activate(() => onEdge(edge)) : {})}>
            <title>{`${from.name} ${word} ${to.name}`}</title>
            <path d={path} fill="none" stroke={colour} strokeWidth={marked ? 2.6 : apart ? 2 : 1.4} strokeDasharray={apart ? '6 4' : undefined}
              markerEnd={isKind(edge) ? `url(#${marked ? 'arrow-looked' : 'arrow'})` : undefined} />
            <rect x={x - across / 2} y={y - 10} width={across} height={20} rx="4" fill="var(--bg)" stroke={marked ? FOCUS : 'none'} />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="13" fontWeight={marked || (apart && conflicts) ? 600 : 400} fill={colour}>{word}</text>
          </g>
        );
      })}
      {[...boxes.values()].map(({ node, name, x, y, width: across }) => {
        const here = node.id === focus;
        const hit = clashing.has(node.id);
        const border = hit ? ERROR : here ? FOCUS : nodeAccent(node.type);
        return (
          <g key={node.id} aria-label={`Show ${name}`} {...activate(() => onSelect(node))}>
            <title>{node.id}</title>
            <rect x={x - across / 2} y={y - HEIGHT / 2} width={across} height={HEIGHT} rx="8" fill={FACE} />
            <rect x={x - across / 2} y={y - HEIGHT / 2} width={across} height={HEIGHT} rx="8" fill={hit ? ERROR : FOCUS}
              fillOpacity={hit ? 0.14 : here ? 0.18 : 0} stroke={border} strokeWidth={here ? 2.6 : 1.4} />
            <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight={here ? 700 : 500} fill="var(--text-primary)">{name}</text>
          </g>
        );
      })}
    </svg>
    </div>
    <div role="group" aria-label="Zoom" style={{ position: 'absolute', right: 2, bottom: 2, display: 'flex', gap: 3 }}>
      <button type="button" style={ZOOM_BUTTON} aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>−</button>
      <button type="button" style={ZOOM_BUTTON} aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>+</button>
      <button type="button" style={ZOOM_BUTTON} title="Fit the whole graph" onClick={() => setZoom(null)}>Fit</button>
    </div>
    </div>
  );
}
