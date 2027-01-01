import { describe, expect, it } from 'vitest';
import { FakeOutline, madeUpClasses, type Parents } from './fakeOutline';
import { ALL_CLOSED, ALL_OPEN, foldMap, isClosed, setClosed } from './folds';
import type { OutlineRow } from './outlineApi';
import { linesOf, mostPins, pinsFor } from './pins';
import { RowCache, piecesOf, wholeBlocks } from './rowCache';
import { readShape } from './shape';

const signal = new AbortController().signal;

const chain = (length: number): Parents =>
  Object.fromEntries(Array.from({ length }, (_, i) => [`level ${String(i + 1).padStart(3, '0')}`, i === 0 ? [] : [`level ${String(i).padStart(3, '0')}`]]));

function cacheOf(server: FakeOutline): RowCache {
  const cache = new RowCache();
  cache.add(server.rows);
  return cache;
}

function pinsAt(server: FakeOutline, top: number, most = 6) {
  const cache = cacheOf(server);
  const pins = pinsFor(top, server.rows.length, most, at => cache.get(at), row => cache.parentsOf(row));
  const lines = pins.first.length + pins.last.length + (pins.hidden.length > 0 ? 1 : 0) + pins.spare;
  return { pins, lines, names: [...pins.first, ...pins.last].map(row => row.label) };
}

describe('rows and their places', () => {
  it('counts closed branches, also inside each other, in both directions', () => {
    const map = foldMap({ allClosed: false, except: new Map([['b', { row: 3, below: 4 }], ['inside', { row: 5, below: 1 }], ['c', { row: 10, below: 2 }], ['leaf', { row: 1, below: 0 }]]) }, null);

    expect(map.hidden).toBe(6);
    expect(Array.from({ length: 9 }, (_, at) => map.toRow(at))).toEqual([0, 1, 2, 3, 8, 9, 10, 13, 14]);
    expect(Array.from({ length: 15 }, (_, row) => map.toVisible(row))).toEqual([0, 1, 2, 3, 3, 3, 3, 3, 4, 5, 6, 6, 6, 7, 8]);
  });

  it('closes everything except the opened branches', async () => {
    const server = new FakeOutline(madeUpClasses(400, 4), { exact: false });
    const shape = readShape((await server.shape('', signal)).shape);
    expect(Array.from(shape.below)).toEqual(server.rows.map(row => row.below));

    const opened = setClosed(ALL_CLOSED, false, [server.rows[1], server.rows[3]]);
    const map = foldMap(opened, shape);
    const shown = server.rows.filter(row => {
      for (let at = row.parent; at > 0; at = server.rows[at].parent) if (at !== 1 && at !== 3) return false;
      return true;
    });

    expect(Array.from({ length: server.rows.length - map.hidden }, (_, at) => map.toRow(at))).toEqual(shown.map(row => row.row));
    expect(isClosed(opened, server.rows[1].id)).toBe(false);
    expect(isClosed(opened, server.rows[2].id)).toBe(true);
    expect(isClosed(ALL_OPEN, server.rows[2].id)).toBe(false);
  });

  it('asks for whole blocks when rows are close together and for single rows when they are far apart', () => {
    expect(piecesOf(wholeBlocks([700, 701, 499], 1200)).text).toBe('0-999');
    expect(piecesOf(wholeBlocks([1100], 1200)).text).toBe('1000-1199');
    expect(piecesOf(wholeBlocks([0, 9000, 20_000, 31_000, 42_000, 42_001], 50_000)).text).toBe('0,9000,20000,31000,42000-42001');
  });

  it('keeps every address short enough for any server on the way', () => {
    const far = Array.from({ length: 640 }, (_, i) => 300_000 + i * 540);
    const { text, rows } = piecesOf(wholeBlocks(far, 650_000));

    expect(rows.size).toBe(120);
    expect(encodeURIComponent(text).length).toBeLessThan(2000);
  });

  it('reads depth, name length and second places from the compact shape', async () => {
    const server = new FakeOutline({ a: [], b: [], shared: ['a', 'b'] });
    const shape = readShape((await server.shape('', signal)).shape);

    expect(server.rows.map(row => row.label)).toEqual(['Thing', 'a', 'shared', 'b', 'shared']);
    expect(Array.from(shape.depth)).toEqual([0, 1, 2, 1, 2]);
    expect([0, 1, 2, 3, 4].map(shape.nameLength)).toEqual([5, 1, 6, 1, 6]);
    expect([0, 1, 2, 3, 4].map(shape.isCopy)).toEqual([false, false, false, false, true]);
  });
});

describe('parents that stay at the top', () => {
  it('shows none at the very top', () => {
    expect(pinsAt(new FakeOutline(madeUpClasses(500)), 0).names).toEqual([]);
  });

  it('pins every parent of every row that can be read, wherever the user scrolls', () => {
    const server = new FakeOutline({ ...madeUpClasses(700, 3), ...Object.fromEntries(Object.entries(chain(6)).map(([id, parents]) => [`z ${id}`, parents.map(p => `z ${p}`)])) });
    for (let top = 0; top < server.rows.length - 20; top += 0.5) {
      const { pins, lines } = pinsAt(server, top);
      const pinned = new Set([...pins.first, ...pins.hidden, ...pins.last].map(row => row.row));
      const firstShown = Math.floor(top + lines + 0.5);
      for (let at = firstShown; at < firstShown + 10 && at < server.rows.length; at++) {
        for (let parent = server.rows[at].parent; parent >= 0; parent = server.rows[parent].parent) {
          expect(pinned.has(parent) || parent >= firstShown, `row ${at} lost its parent ${parent} at ${top}`).toBe(true);
        }
      }
    }
  });

  it('never shows a parent that the first readable row does not have', () => {
    const server = new FakeOutline({ ...madeUpClasses(700, 3), ...Object.fromEntries(Object.entries(chain(9)).map(([id, parents]) => [`m ${id}`, parents.map(p => `m ${p}`)])), 'z alone': [] });
    let spare = 0;
    for (let top = 0; top < server.rows.length - 20; top += 0.5) {
      const { pins, lines } = pinsAt(server, top);
      const mine = new Set<number>();
      for (let parent = server.rows[Math.floor(top + lines + 0.5)].parent; parent >= 0; parent = server.rows[parent].parent) mine.add(parent);
      expect([...pins.first, ...pins.hidden, ...pins.last].filter(row => !mine.has(row.row)).map(row => row.label), `at ${top}`).toEqual([]);
      spare += pins.spare;
    }
    expect(spare).toBeGreaterThan(0);
  });

  it('shortens a long chain to the first two and the last three and keeps the rest for a list', () => {
    const { pins, lines, names } = pinsAt(new FakeOutline(chain(24)), 20);

    expect(lines).toBe(6);
    expect(names).toEqual(['Thing', 'level 001', 'level 021', 'level 022', 'level 023']);
    expect(pins.under!.label).toBe('level 024');
    expect(pins.hidden.map(row => row.label)).toEqual(Array.from({ length: 19 }, (_, i) => `level ${String(i + 2).padStart(3, '0')}`));
  });

  it('leaves most of a small screen to the rows', () => {
    expect([2, 5, 8, 10, 20, 60].map(mostPins)).toEqual([0, 2, 3, 4, 6, 6]);
    expect(pinsAt(new FakeOutline(chain(24)), 20, 2).lines).toBe(2);
    expect(pinsAt(new FakeOutline(chain(24)), 20, 1).lines).toBe(1);
  });

  it('knows which lines run on past a row', () => {
    const server = new FakeOutline({ a: [], b: ['a'], c: ['b'], d: ['b'], e: ['a'], f: [] , g: ['f'] });
    const cache = cacheOf(server);
    const lines = Object.fromEntries(server.rows.map(row => [row.label, linesOf(row, cache.parentsOf(row))]));

    expect(lines).toEqual({ Thing: '', a: '1', b: '11', c: '111', d: '110', e: '10', f: '0', g: '00' });
  });

  it('copes with parents that were not sent', () => {
    const server = new FakeOutline(chain(9));
    const cache = new RowCache();
    cache.add(server.rows.slice(6));
    const last = server.rows[9];

    expect(cache.parentsOf(last).map(row => row.row)).toEqual([6, 7, 8]);
    expect(linesOf(last, cache.parentsOf(last))).toHaveLength(9);
  });
});

describe('finding a class in the loaded rows', () => {
  const cache = cacheOf(new FakeOutline({ a: [], b: [], shared: ['a', 'b'] }));
  const at = (row?: OutlineRow) => row?.row;

  it('prefers the full entry, or the place under the named parent', () => {
    expect(at(cache.find({ id: 'shared' }))).toBe(2);
    expect(at(cache.find({ id: 'shared', under: 'b' }))).toBe(4);
    expect(at(cache.find({ id: 'shared', under: 'x' }))).toBeUndefined();
  });

  it('keeps the wanted rows with their parents and drops the others', () => {
    const small = cacheOf(new FakeOutline(madeUpClasses(300, 3)));
    small.keepOnly([250, -1]);
    const kept = small.get(250)!;

    expect(small.size).toBe(kept.depth + 1);
    expect(small.parentsOf(kept).length).toBe(kept.depth);
  });
});
