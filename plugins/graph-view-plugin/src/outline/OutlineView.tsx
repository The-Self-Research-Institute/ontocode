import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClassHierarchyContextAction } from '../components/ClassHierarchyPanel';
import { GraphLoadNotice } from '../components/GraphLoadStatus';
import { SlowLoadHelp } from '../components/GraphLoading';
import { ContextMenu } from '../components/HierarchyContextMenu';
import { count } from '../services/graphLoad';
import { OutlineBar } from './OutlineBar';
import { OutlineBoundary } from './OutlineBoundary';
import { NARROW, OutlineFit } from './OutlineFit';
import { OutlinePins } from './OutlinePins';
import { OutlineRowView } from './OutlineRowView';
import { OutlineStrip, OutlineTops } from './OutlineSide';
import { COPY, type OutlineRow } from './outlineApi';
import { pressKey } from './outlineKeys';
import type { OutlineStore } from './outlineStore';
import { OUTLINE_CSS } from './outlineStyles';
import { linesOf } from './pins';
import { columnOf, gridFor } from './treeLines';
import { useOutlineScreen } from './useOutlineScreen';

const OVERSCAN = 8;
const WIDE = 960;
const MEDIUM = 720;

interface Props {
  store: OutlineStore;
  dark: boolean;
  selectedId: string | null;
  fit: boolean;
  onFit: (open: boolean) => void;
  findRef: React.RefObject<HTMLInputElement | null>;
  actions: ClassHierarchyContextAction[];
  mayRename: boolean;
  onAction: (action: string, row: OutlineRow) => void;
  onPick: (row: OutlineRow) => void;
  onRename: (row: OutlineRow, label: string) => void;
}

function Outline({ store, dark, selectedId, fit, onFit, findRef, actions, mayRename, onAction, onPick: tell, onRename }: Props) {
  const { root, scroller, width, paneWidth, onPick, pickSoon } = useOutlineScreen(store, selectedId, tell);
  const [menu, setMenu] = useState<{ x: number; y: number; row: OutlineRow } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; under?: string; text: string } | null>(null);
  const clickedPin = useRef(false);
  const clickedFirst = useRef<OutlineRow | undefined>(undefined);
  const { info, rows, map, cursor, found, visible, problem } = store;
  const grid = useMemo(() => gridFor(paneWidth, info.maxDepth, store.rowHeight), [paneWidth, info.maxDepth, store.rowHeight]);
  const matches = useMemo(() => new Set([...found?.rows ?? [], ...found?.first ?? []]), [found]);
  const pins = store.pins();
  const lastSeen = Math.max(0, Math.min(visible, Math.ceil(store.top + store.height)) - 1);
  const seen = { first: map.toRow(Math.floor(store.top)), last: map.toRow(lastSeen) };
  const topRow = pins.under?.row ?? seen.first;
  const inRetired = info.retired !== undefined && info.retired.tops > 0 && topRow >= info.retired.from;
  const currentTop = inRetired ? info.retired!.from : info.tops.reduce((current, { row }) => (row <= topRow ? row : current), -1);
  const offers = (action: string) => actions.some(({ id }) => id === action);

  const go = useCallback((row: number) => {
    void store.showRow(row);
    pickSoon();
    scroller.current?.focus({ preventScroll: true });
  }, [store, scroller, pickSoon]);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(closeMenu, [closeMenu, info]);
  const goTop = useCallback((row: number) => store.goTo(row), [store]);
  const closeFit = useCallback(() => onFit(false), [onFit]);

  const rowOf = (target: EventTarget): OutlineRow | undefined => {
    const number = (target as Element).closest<HTMLElement>('[data-row]')?.dataset.row;
    return number === undefined ? undefined : rows.get(Number(number));
  };
  const partOf = (target: EventTarget) => (target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;

  const click = (event: React.MouseEvent) => {
    if (event.detail > 1 && clickedPin.current) return;
    clickedPin.current = (event.target as Element).closest('.oc-pins') !== null;
    const row = rowOf(event.target);
    if (!row || (event.target as Element).tagName === 'INPUT') return;
    const part = partOf(event.target);
    if (part === 'fold') store.toggle(row);
    else if (part === 'elsewhere' && row.elsewhere) go(row.elsewhere.row);
    else if (clickedPin.current) go(row.row);
    else if (event.detail < 2) {
      clickedFirst.current = row;
      store.pick(row.row);
      if (row.row > 0) onPick(row);
    }
  };
  const doubleClick = (event: React.MouseEvent) => {
    const row = clickedFirst.current;
    if (!row || clickedPin.current || partOf(event.target) || (event.target as Element).tagName === 'INPUT') return;
    if (row.flags & COPY && row.elsewhere) go(row.elsewhere.row);
    else store.toggle(row);
  };
  const openMenu = (event: React.MouseEvent) => {
    const row = rowOf(event.target) ?? rows.get(cursor);
    if ((event.target as Element).tagName === 'INPUT') return;
    event.preventDefault();
    event.stopPropagation();
    const at = rowOf(event.target) ? null : document.getElementById(`oc-row-${cursor}`)?.getBoundingClientRect();
    if (row && row.row > 0) setMenu({ row, x: at ? at.left + 60 : event.clientX, y: at ? at.bottom : event.clientY });
  };
  const act = (action: string, row: OutlineRow) => {
    setMenu(null);
    if (action === 'fold') store.toggle(row);
    else if (action === 'full-entry' && row.elsewhere) go(row.elsewhere.row);
    else if (action === 'copy-iri') void store.copy(row.id);
    else if (action === 'copy-name') void store.copy(row.label);
    else if (action === 'copy-names') void store.copyNames(row);
    else if (action === 'rename' && mayRename) {
      void store.showRow(row.row);
      setRenaming({ id: row.id, under: rows.get(row.parent)?.id, text: row.label });
    }
    else onAction(action, row);
  };
  const press = (event: React.KeyboardEvent) => {
    if (event.key === '/' || (event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      findRef.current?.select();
      return;
    }
    const row = rows.get(cursor);
    if (event.ctrlKey || event.metaKey || event.altKey || (event.target as Element).closest('button')) return;
    if (row && row.row > 0 && event.key === 'F2' && offers('rename')) act('rename', row);
    else if (row && row.row > 0 && event.key === 'Delete' && offers('delete')) act('delete', row);
    else {
      const pressed = pressKey(store, event.key);
      if (!pressed) return;
      if (pressed === 'moved') pickSoon();
      if (pressed === 'pick' && row && row.row > 0) onPick(row);
    }
    event.preventDefault();
  };
  const step = (by: 1 | -1) => {
    if (fit) closeFit();
    store.step(by);
    pickSoon();
  };
  const finishRename = (row: OutlineRow, label: string | null, byKey: boolean) => {
    setRenaming(null);
    if (byKey) scroller.current?.focus({ preventScroll: true });
    if (label && label !== row.label) onRename(row, label);
  };

  const shown: React.ReactNode[] = [];
  let renamingIsShown = false;
  for (let at = Math.max(0, Math.floor(store.top) - OVERSCAN); at < Math.min(visible, Math.ceil(store.top + store.height) + OVERSCAN); at++) {
    const number = map.toRow(at);
    const row = rows.get(number);
    if (!row) {
      shown.push(<div key={number} className="oc-waiting" data-testid="graph-outline-waiting" style={{ top: at * grid.height + grid.height / 2 - 4, left: columnOf(grid, 2) }} />);
      continue;
    }
    const parents = rows.parentsOf(row);
    const parent = parents[parents.length - 1];
    const isRenaming = renaming?.id === row.id && renaming.under === parent?.id;
    renamingIsShown ||= isRenaming;
    shown.push(
      <OutlineRowView
        key={`${parent?.id ?? ''} ${row.id}`} row={row} at={at} lines={linesOf(row, parents).slice(0, grid.levels)} grid={grid} closed={store.isClosed(row)}
        selected={number === cursor || menu?.row === row} matched={matches.has(number)} siblings={parent?.direct}
        note={number === 0 && info.retired ? `${count(info.retired.classes)} of them ${info.retired.classes === 1 ? 'is' : 'are'} retired${width < NARROW ? '' : ' (no longer used)'}` : undefined}
        rename={isRenaming ? { text: renaming.text, onText: text => setRenaming({ ...renaming, text }), onEnd: (label, byKey) => finishRename(row, label, byKey) } : undefined}
      />
    );
  }

  useEffect(() => {
    if (renaming && !renamingIsShown) setRenaming(null);
  }, [renaming, renamingIsShown]);

  const ownActions = (row: OutlineRow): ClassHierarchyContextAction[] => [
    ...(row.below > 0 ? [{ id: 'fold', label: store.isClosed(row) ? 'Open this branch' : 'Close this branch', separatorBefore: true }] : []),
    ...(row.flags & COPY ? [{ id: 'full-entry', label: 'Go to its other place', separatorBefore: true }] : []),
    { id: 'copy-name', label: 'Copy name', separatorBefore: true },
    ...(row.count > 0 || row.direct > 0 ? [{ id: 'copy-names', label: row.count === 1 ? 'Copy name and the one below' : `Copy name and all ${row.count > 0 ? count(row.count) : 'names'} below` }] : []),
    { id: 'copy-iri', label: 'Copy web address (IRI)' }
  ];
  const left = info.declared - info.classes;

  return (
    <div className={`oc-outline${dark ? ' oc-dark' : ''}`} data-testid="graph-outline" ref={root}>
      <style>{OUTLINE_CSS}</style>
      {problem && <GraphLoadNotice text={problem.text} onRetry={() => store.retry()} />}
      {left > 0 && <GraphLoadNotice text={`This ontology is very large. ${count(left)} of its ${count(info.declared)} classes cannot be shown here.`} />}
      <OutlineBar store={store} findRef={findRef} onStep={step} mayEdit={mayRename && offers('delete')} />
      <div className="oc-body">
        <div
          className="oc-scroll" ref={scroller} tabIndex={0} role="tree" aria-label="Classes of this ontology" data-testid="graph-outline-scroll"
          aria-activedescendant={cursor >= 0 ? `oc-row-${cursor}` : undefined}
          onScroll={event => {
            closeMenu();
            store.scroll(event.currentTarget.scrollTop / store.rowHeight);
          }}
          onClick={click} onDoubleClick={doubleClick} onContextMenu={openMenu} onKeyDown={press}
        >
          <OutlinePins pins={pins} grid={grid} selected={cursor} onGo={go} />
          <div className="oc-rows" style={{ height: visible * grid.height }}>{shown}</div>
        </div>
        {info.total === 0 && !problem && <div className="oc-opening" role="status">
            <div>Opening the classes…</div>
            <SlowLoadHelp onRetry={() => store.reload(true)} />
          </div>}
        {width >= MEDIUM && info.total > 0 && (
          <div className="oc-side">
            <OutlineStrip store={store} dark={dark} seen={seen} />
            {width >= WIDE && <OutlineTops tops={info.tops} total={info.topCount} current={currentTop} retired={info.retired} onGo={goTop} />}
          </div>
        )}
        {fit && info.total > 0 && <OutlineFit store={store} dark={dark} seen={seen} onClose={closeFit} onPick={row => { closeFit(); go(row); }} />}
      </div>
      {visible > 0 && (
        <div className="oc-foot">
          {store.top >= 1 && <button type="button" className="oc-start" title="Go to the beginning of the list" onClick={() => goTop(0)}>↑ Top</button>}
          <span className="oc-place" data-testid="graph-outline-place">Rows <b>{count(Math.floor(store.top) + 1)}–{count(lastSeen + 1)}</b> of <b>{count(visible)}</b>{info.total > info.classes + 1 && (width < MEDIUM ? ' (some classes repeat)' : '. A class that is in two groups has two rows')}</span>
          {width >= MEDIUM && <span className="oc-hint">Ctrl + scroll to zoom · click a blue dot to close its branch</span>}
          {width >= WIDE && (
            <>
              <span className="oc-key"><i style={{ width: 11, height: 11, background: 'var(--oc-dot)' }} />has subclasses</span>
              <span className="oc-key"><i style={{ width: 7, height: 7, background: 'var(--oc-leaf)' }} />no subclasses</span>
              <span className="oc-key"><i style={{ width: 8, height: 8, background: 'var(--oc-second)' }} />also listed in another group</span>
            </>
          )}
        </div>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} actions={[...actions, ...ownActions(menu.row)]} onSelect={action => act(action, menu.row)} onClose={closeMenu} />}
    </div>
  );
}

export function OutlineView({ onFail, ...props }: Props & { onFail: () => void }) {
  return <OutlineBoundary onFail={onFail}><Outline {...props} /></OutlineBoundary>;
}
