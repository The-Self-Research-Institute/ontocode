import React, { memo } from 'react';
import { count } from '../services/graphLoad';
import { COPY, DEPRECATED, GONE, LOOP, SHARED_NAME, type OutlineRow } from './outlineApi';
import { columnOf, lettersAfter, treePath, type Grid } from './treeLines';

const TEXT = 13.5;
const WORTH_A_NUMBER = 10;
const BIG = 1000;
const MANY_DIRECT = 200;
const ROOM_FOR_AN_ADDRESS = 50;
const BETWEEN = 8;
const PILL_TEXT = 0.82;

function dotOf(row: OutlineRow): { radius: number; color: string } {
  if (row.row === 0) return { radius: 6, color: 'var(--oc-thing)' };
  if (row.flags & COPY) return { radius: 4, color: 'var(--oc-second)' };
  return row.direct > 0 ? { radius: 5.5, color: 'var(--oc-dot)' } : { radius: 3.5, color: 'var(--oc-leaf)' };
}

export function pillOf(row: OutlineRow, closed: boolean, selected = false): { text: string; big: boolean } | null {
  if (row.row === 0) return { text: `${count(row.count)} classes`, big: false };
  if (row.flags & COPY) return row.count > 0 ? { text: `${count(row.count)} below`, big: false } : null;
  if (closed) return { text: row.count < 0 ? '▸ closed' : `▸ ${count(row.count)} below`, big: true };
  if (selected && row.count > row.direct) return { text: `${count(row.count)} below, ${count(row.direct)} directly`, big: row.count >= BIG };
  if (row.direct >= MANY_DIRECT) return { text: `${count(row.direct)} direct subclasses`, big: true };
  return row.count >= WORTH_A_NUMBER ? { text: `${count(row.count)} below`, big: row.count >= BIG } : null;
}

const isolated = (name: string): string => `\u2068${name}\u2069`;

export function otherPlaceOf({ flags, elsewhere, count: below }: OutlineRow): string | null {
  if (!elsewhere) return null;
  if (flags & COPY && below > 0) return `listed under ${isolated(elsewhere.under)}`;
  return `also under ${isolated(elsewhere.under)}${elsewhere.places > 2 ? ` +${elsewhere.places - 2}` : ''}`;
}

export function placeText(row: OutlineRow, room: number): string | null {
  const text = otherPlaceOf(row);
  if (!text || text.length * PILL_TEXT <= room) return text;
  const others = row.elsewhere!.places - 1;
  return `+${count(others)} group${others === 1 ? '' : 's'}`;
}

export const needsAddress = (row: OutlineRow, letters: number): boolean =>
  row.row > 0 && ((row.flags & SHARED_NAME) !== 0 || (letters >= ROOM_FOR_AN_ADDRESS && row.label.length > letters));

interface Props {
  row: OutlineRow;
  at?: number;
  lines: string;
  grid: Grid;
  closed: boolean;
  selected: boolean;
  matched: boolean;
  siblings?: number;
  note?: string;
  rename?: { text: string; onText: (text: string) => void; onEnd: (label: string | null, byKey: boolean) => void };
}

export const OutlineRowView = memo(function OutlineRowView({ row, at, lines, grid, closed, selected, matched, siblings, note, rename }: Props) {
  const { height, zoom, levels, letters } = grid;
  const dot = dotOf(row);
  const radius = dot.radius * zoom;
  const x = columnOf(grid, row.depth);
  const middle = Math.round(height / 2) + 0.5;
  const canFold = row.row > 0 && row.below > 0;
  const pill = at === undefined ? null : pillOf(row, closed, selected);
  const other = placeText(row, lettersAfter(grid, row.depth) - row.label.length - (pill?.text.length ?? 0) - BETWEEN);
  const second = (row.flags & COPY) !== 0;
  const name = ['oc-name', row.direct > 0 || row.row === 0 ? 'oc-branch' : '', second ? 'oc-second' : '', row.flags & DEPRECATED ? 'oc-retired' : ''].join(' ');
  return (
    <div
      id={at === undefined ? undefined : `oc-row-${row.row}`}
      className={`oc-row${selected ? ' oc-selected' : ''}${matched ? ' oc-match' : ''}${row.flags & GONE ? ' oc-gone' : ''}`}
      data-row={row.row}
      data-testid={at === undefined ? 'graph-outline-pin' : 'graph-outline-row'}
      {...(at === undefined ? { role: 'presentation' } : {
        role: 'treeitem', 'aria-level': row.depth + 1, 'aria-expanded': canFold ? !closed : undefined, 'aria-selected': selected,
        'aria-posinset': row.ordinal || 1, 'aria-setsize': siblings ?? -1
      })}
      title={row.row === 0 ? undefined : `${row.label}\n${row.id}${row.flags & DEPRECATED ? '\nRetired (deprecated): kept so that old links still work' : ''}`}
      style={{ height, top: at === undefined ? undefined : at * height, paddingLeft: x + radius + 6, fontSize: TEXT * zoom }}
    >
      <svg width={x + 12} height={height} aria-hidden="true">
        <path d={treePath(grid, row.depth, lines, radius, canFold && !closed)} />
        <circle cx={Math.round(x) + 0.5} cy={middle} r={radius} fill={dot.color} />
        {closed && <circle cx={Math.round(x) + 0.5} cy={middle} r={radius + 3.5} fill="none" stroke="var(--oc-ring)" strokeWidth={1.5} />}
      </svg>
      {canFold && <span className="oc-fold" data-act="fold" style={{ left: x - 11 }} title={closed ? 'Open this branch' : 'Close this branch'} />}
      {rename
        ? (
          <input
            className="oc-rename" aria-label={`New name for ${row.label}`} value={rename.text} autoFocus
            onChange={e => rename.onText(e.currentTarget.value)}
            onFocus={e => e.currentTarget.select()}
            onBlur={() => rename.onEnd(null, false)}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') rename.onEnd(rename.text.trim() || null, true);
              if (e.key === 'Escape') rename.onEnd(null, true);
            }}
          />
        )
        : <span className={name} dir="auto">{row.label}</span>}
      {row.depth > levels && <span className="oc-note">level {row.depth}</span>}
      {needsAddress(row, letters) && <span className={`oc-address${row.flags & SHARED_NAME ? ' oc-shared' : ''}`}><bdi>{row.id.replace(/^https?:\/\//, '')}</bdi></span>}
      {pill && <span className={`oc-pill${pill.big ? ' oc-big' : ''}`}>{pill.text}</span>}
      {other && <span className="oc-pill oc-also" data-act="elsewhere" title={second && row.count > 0 ? 'This class belongs to several groups. What is below it is listed only once. Click to go there.' : `This class belongs to several groups, ${otherPlaceOf(row)}. Click to go to the other place.`}>{other}</span>}
      {row.flags & LOOP ? <span className="oc-note" title="One of its subclasses is also a parent further up, so that line is not drawn again.">loop</span> : null}
      {note && <span className="oc-note">{note}</span>}
    </div>
  );
});
