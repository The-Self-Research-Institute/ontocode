import { describe, expect, it } from 'vitest';
import { FakeOutline } from './fakeOutline';
import { needsAddress, otherPlaceOf, pillOf, placeText } from './OutlineRowView';
import { dotOnSheet, markOnSheet, placeOnSheet, rowOnSheet, rowUnder, sheetOf } from './overviewDrawing';
import { columnOf, gridFor, lettersAfter, treePath } from './treeLines';

const children = (count: number, parent: string) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${parent} ${i}`, [parent]]));

describe('what a row says', () => {
  const server = new FakeOutline({
    few: [], ...children(9, 'few'), some: [], ...children(12, 'some'), many: [], ...children(240, 'many'),
    shared: ['few', 'some', 'many'], twice: ['few', 'some']
  });
  const row = (label: string, copy = false) => server.rows.find(one => one.label === label && (one.flags & 1) === (copy ? 1 : 0))!;

  it('counts what is below a class only when that is worth reading', () => {
    expect(pillOf(row('few 1'), false)).toBeNull();
    expect(pillOf(row('some'), false)).toEqual({ text: '14 below', big: false });
    expect(pillOf(row('many'), false)).toEqual({ text: '241 direct subclasses', big: true });
    expect(pillOf(server.rows[0], false)!.text).toBe('266 classes');
  });

  it('says for the chosen class how many of them are directly below it', () => {
    expect(pillOf({ ...row('some'), direct: 9 }, false, true)).toEqual({ text: '14 below, 9 directly', big: false });
    expect(pillOf({ ...row('few'), count: 3, direct: 1 }, false, true)!.text).toBe('3 below, 1 directly');
    expect(pillOf(row('some'), false, true)!.text).toBe('14 below');
  });

  it('always says how much a closed branch hides, and never guesses a number it does not have', () => {
    expect(pillOf(row('few'), true)!.text).toBe('▸ 11 below');
    expect(pillOf({ ...row('few'), count: -1 }, true)!.text).toBe('▸ closed');
    expect(pillOf({ ...row('few'), count: -1 }, false)).toBeNull();
  });

  it('names the other places of a class with several parents', () => {
    expect(otherPlaceOf(row('few 1'))).toBeNull();
    expect(otherPlaceOf(row('twice'))).toBe('also under \u2068some\u2069');
    expect(otherPlaceOf(row('twice', true))).toBe('also under \u2068few\u2069');
    expect(otherPlaceOf(row('shared'))).toMatch(/^also under \u2068\w+\u2069 \+1$/);
    expect(pillOf(row('shared', true), false)).toBeNull();
    const twoGroups = new FakeOutline({ alpha: [], beta: [], shared: ['alpha', 'beta'], 'shared 1': ['shared'], 'shared 2': ['shared'] });
    const second = twoGroups.rows.find(one => one.label === 'shared' && one.flags & 1)!;
    expect(pillOf(second, false)).toEqual({ text: '2 below', big: false });
    expect(otherPlaceOf(second)).toBe('listed under \u2068alpha\u2069');
  });

  it('says it in two words where a whole name would be cut', () => {
    expect(placeText(row('few 1'), 0)).toBeNull();
    expect(placeText(row('twice'), 40)).toBe(otherPlaceOf(row('twice')));
    expect(placeText(row('twice'), 10)).toBe('+1 group');
    expect(placeText(row('shared'), 10)).toBe('+2 groups');
    const [narrow, wide] = [360, 1200].map(width => lettersAfter(gridFor(width, 8, 28), 3));
    expect(narrow).toBeLessThan(45);
    expect(wide).toBeGreaterThan(140);
  });

  it('shows the web address when names are the same or will be cut, if there is room', () => {
    const twins = new FakeOutline({ 'http://a/x': [], 'http://b/x': [], 'http://c/y': [] }, { labels: { 'http://a/x': 'Heart', 'http://b/x': 'heart', 'http://c/y': 'l'.repeat(90) } });
    const [, heart, , long] = twins.rows;
    expect(needsAddress(heart, 20)).toBe(true);
    expect(needsAddress(long, 80)).toBe(true);
    expect(needsAddress(long, 200)).toBe(false);
    expect(needsAddress(long, 30)).toBe(false);
    expect(needsAddress(row('few'), 80)).toBe(false);
  });
});

describe('lines between a class and its parent', () => {
  it('keeps names on the screen however deep the tree is', () => {
    for (const width of [340, 700, 1500]) {
      for (const depth of [3, 12, 60, 5000]) {
        const grid = gridFor(width, depth, 28);
        expect(columnOf(grid, depth)).toBeLessThan(width * 0.5);
        expect(grid.step).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it('draws a corner to the parent, goes on for later brothers, and down to its own subclasses', () => {
    const grid = { step: 20, levels: 10, height: 28, zoom: 1, letters: 80, across: 145 };
    expect(treePath(grid, 0, '', 6, true)).toBe('M20.5 20.5V28');
    expect(treePath(grid, 1, '0', 4, false)).toBe('M20.5 0V14.5M20.5 14.5H35.5');
    expect(treePath(grid, 1, '1', 4, false)).toBe('M20.5 0V28M20.5 14.5H35.5');
    expect(treePath(grid, 2, '10', 4, true)).toBe('M20.5 0V28M40.5 0V14.5M40.5 14.5H55.5M60.5 18.5V28');
  });

  it('joins classes below the last column that fits to the class above', () => {
    const grid = { step: 20, levels: 3, height: 28, zoom: 1, letters: 80, across: 145 };
    expect(columnOf(grid, 9)).toBe(columnOf(grid, 3));
    expect(treePath(grid, 9, '000', 4, false)).toBe('M80.5 0V10.5');
  });
});

describe('fit to screen', () => {
  it('gives every class its own place and finds it again under the pointer', () => {
    for (const [total, width, height] of [[2001, 900, 500], [50_271, 1500, 690], [650_000, 1500, 690], [50_000, 360, 560]]) {
      const sheet = sheetOf(total, 12, width, height);
      for (const row of [0, 1, sheet.perColumn - 1, sheet.perColumn, Math.floor(total / 2), total - 1]) {
        const { x, y } = placeOnSheet(sheet, row);
        expect(x).toBeLessThan(width);
        expect(y + sheet.rowHeight).toBeLessThanOrEqual(height);
        expect(rowOnSheet(sheet, x + sheet.columnWidth / 2, y + sheet.rowHeight / 2)).toBe(row);
      }
      const match = Math.floor(total / 2);
      const dot = dotOnSheet(sheet, match);
      expect(rowUnder(sheet, dot.x, dot.y, [match])).toBe(match);
      expect(rowUnder(sheet, dot.x, dot.y + 3, [match])).toBe(match);
      expect(rowOnSheet(sheet, dot.x, dot.y)).toBe(match);
      const mark = markOnSheet(sheet, match, 12, 200);
      expect(mark.wide).toBeGreaterThan(0);
      expect(rowOnSheet(sheet, mark.x + 0.01, dot.y)).toBe(match);
      expect(rowOnSheet(sheet, mark.x + mark.wide - 0.01, dot.y)).toBe(match);
      expect(rowOnSheet(sheet, 2, 2)).toBe(-1);
      expect(rowOnSheet(sheet, width - 1, height - 1)).toBe(-1);
    }
  });
});
