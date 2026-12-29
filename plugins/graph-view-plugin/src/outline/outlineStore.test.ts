import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphLoadError } from '../services/graphLoad';
import { GraphTooLargeError } from '../services/graphRequests';
import { FakeOutline, madeUpClasses, type Parents } from './fakeOutline';
import { GONE } from './outlineApi';
import { OutlineStore } from './outlineStore';
import type { Kept } from './place';

const SCREEN = 560;

const settle = () => vi.advanceTimersByTimeAsync(400);

async function opened(server: FakeOutline, before: Kept | null = null, onTooLarge = () => undefined) {
  const store = new OutlineStore(server, onTooLarge, before);
  store.resize(SCREEN);
  store.open();
  await settle();
  return store;
}

const onScreen = (store: OutlineStore): string[] => {
  const names: string[] = [];
  for (let at = Math.ceil(store.top); at + 1 <= store.top + store.height && at < store.visible; at++) {
    names.push(store.rows.get(store.map.toRow(at))?.label ?? '…');
  }
  return names;
};

const rowOf = (server: FakeOutline, label: string) => server.rows.find(row => row.label === label)!;
const cursorName = (store: OutlineStore) => store.rows.get(store.cursor)?.label;

const animals: Parents = {
  animal: [], bird: ['animal'], eagle: ['bird'], owl: ['bird'], cat: ['animal'], lion: ['cat'], tiger: ['cat'], dog: ['animal'], puppy: ['dog'],
  plant: [], rose: ['plant'], tulip: ['plant'], stone: []
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('opening and scrolling', () => {
  it('opens at the top at normal size with one request', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);

    expect(server.asked).toEqual(['page 0-499']);
    expect(store.top).toBe(0);
    expect(store.rowHeight).toBe(28);
    expect(onScreen(store)[0]).toBe('Thing');
    expect(onScreen(store)).not.toContain('…');
    expect(store.info.total).toBe(5001);
  });

  it('loads the next rows before they come into view, always in the same blocks', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    server.asked = [];

    for (let top = 0; top <= 2000; top += 10) {
      store.scroll(top);
      await vi.advanceTimersByTimeAsync(130);
      expect(onScreen(store)).not.toContain('…');
    }

    expect(server.asked).toEqual(['page 500-999', 'page 1000-1499', 'page 1500-1999', 'page 2000-2499']);
  });

  it('shows the right rows after a long jump and forgets the request for rows that were passed', async () => {
    const server = new FakeOutline(madeUpClasses(30_000), { exact: false });
    const stopped: string[] = [];
    const store = await opened(server);
    server.before = (part, signal) => new Promise(done => {
      signal.addEventListener('abort', () => { stopped.push(part); done(); });
      setTimeout(done, 300);
    });

    store.scroll(9000);
    await vi.advanceTimersByTimeAsync(150);
    store.scroll(22_000);
    await vi.advanceTimersByTimeAsync(700);

    expect(stopped).toEqual(['page 8500-9499']);
    expect(onScreen(store)).toEqual(server.rows.slice(22_000, 22_020).map(row => row.label));
  });

  it('reaches the last class and never scrolls past it', async () => {
    const server = new FakeOutline(madeUpClasses(3000), { exact: false });
    const store = await opened(server);
    store.moveTo(Infinity);
    await settle();

    expect(cursorName(store)).toBe(server.rows[3000].label);
    expect(store.top).toBe(3001 - 20);
    expect(onScreen(store).slice(-1)[0]).toBe(server.rows[3000].label);
  });

  it('shows a top class without subclasses when the user jumps to it, also when it is not loaded yet', async () => {
    const server = new FakeOutline({ ...madeUpClasses(3000), 'x lonely 1': [], 'x lonely 2': [], ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`y ${i}`, []])) }, { exact: false });
    const store = await opened(server);
    expect(store.rows.get(rowOf(server, 'x lonely 2').row)).toBeUndefined();
    store.goTo(rowOf(server, 'x lonely 2').row);
    await settle();
    const { first, last } = store.pins();

    expect(onScreen(store).slice(first.length + last.length)[0]).toBe('x lonely 2');
  });

  it('keeps a limited number of rows in memory', async () => {
    const server = new FakeOutline(madeUpClasses(60_000), { exact: false });
    const store = await opened(server);
    for (let top = 0; top < 59_000; top += 400) {
      store.scroll(top);
      await vi.advanceTimersByTimeAsync(130);
    }

    expect(store.rows.size).toBeLessThanOrEqual(31_000);
    expect(onScreen(store)).not.toContain('…');
  });

  it('keeps the list within the height a browser can scroll', async () => {
    const server = new FakeOutline(madeUpClasses(3000), { exact: false });
    const page = server.page.bind(server);
    server.page = async (...asked) => ({ ...await page(...asked), total: 650_000 });
    const store = await opened(server);

    expect(store.rowHeight).toBe(24);
    store.zoom(2);
    expect(store.rowHeight * store.visible).toBeLessThanOrEqual(16_000_000);
  });
});

describe('closing and opening branches', () => {
  it('hides everything below a closed class and shows it again in the same place', async () => {
    const store = await opened(new FakeOutline(animals));
    const all = onScreen(store);
    const cat = store.rows.get(5)!;
    expect(cat.label).toBe('cat');

    store.toggle(cat);
    expect(onScreen(store)).toEqual(all.filter(name => !['lion', 'tiger'].includes(name)));
    expect(store.isClosed(cat)).toBe(true);

    store.toggle(cat);
    expect(onScreen(store)).toEqual(all);
  });

  it('keeps a pinned parent where it was when it is closed from the top of the screen', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    store.scroll(900);
    await settle();
    const parent = store.pins().first.slice(-1)[0];
    const line = store.pins().first.length - 1;

    store.toggle(parent);

    expect(store.map.toVisible(parent.row) - store.top).toBe(line);
  });

  it('closes everything to the top classes and loads only what is shown', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    server.asked = [];
    await store.closeAll();
    await settle();

    expect(onScreen(store)).toEqual(['Thing', 'c000000']);
    store.toggle(store.rows.get(1)!);
    await settle();
    expect(store.visible).toBe(2 + 12);
    expect(onScreen(store)).not.toContain('…');
    expect(server.asked.filter(part => part.startsWith('page')).length).toBeLessThanOrEqual(2);

    expect(store.said).toBe('');
    store.openAll();
    expect(store.said).toBe('');
    expect(store.visible).toBe(5001);
  });

  it('opens the closed parents of a class that is looked up', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    await store.closeAll();
    expect(onScreen(store)).toEqual(['Thing', 'animal', 'plant', 'stone']);

    await store.reveal({ id: 'tiger' });

    expect(cursorName(store)).toBe('tiger');
    expect(onScreen(store)).toEqual(['Thing', 'animal', 'bird', 'cat', 'lion', 'tiger', 'dog', 'plant', 'stone']);
  });
});

describe('after a change', () => {
  const grown = (parents: Parents, extra: number): Parents => ({
    ...parents, ...Object.fromEntries(Array.from({ length: extra }, (_, i) => [`a${i}`, ['c000001']]))
  });

  it('stays on the same class when classes are added above', async () => {
    const parents = madeUpClasses(5000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    store.scroll(2500.25);
    await settle();
    const before = onScreen(store);

    server.change(grown(parents, 40));
    store.reload();
    expect(onScreen(store)).toEqual(before);
    await settle();

    expect(onScreen(store)).toEqual(before);
    expect(store.top % 1).toBeCloseTo(0.25);
    expect(store.info.total).toBe(5041);
  });

  it('asks for nothing more when nothing changed', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    server.asked = [];
    store.reload();
    await settle();

    expect(server.asked).toEqual([`places ${onScreen(store).length}`]);
  });

  const lineOf = (store: OutlineStore, label: string) => onScreen(store).indexOf(label);

  it('keeps every other row on its line when the first class on the screen moves far away', async () => {
    const parents = madeUpClasses(3000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    store.scroll(rowOf(server, 'c001300').row);
    await settle();
    const [first, ...others] = onScreen(store);
    expect(first).toBe('c001300');

    server.change({ ...parents, c001300: ['c000012'] });
    store.reload();
    await settle();

    expect(lineOf(store, first)).toBe(-1);
    expect(others.map(name => lineOf(store, name))).toEqual(others.map((_, i) => i + 1));
  });

  it('follows the selected class when it moves far away, but only when it was on the screen', async () => {
    const parents = madeUpClasses(3000);
    for (const seen of [true, false]) {
      const server = new FakeOutline(parents, { exact: false });
      const store = await opened(server);
      store.scroll(rowOf(server, 'c001300').row - 9);
      await settle();
      store.pick(rowOf(server, 'c001300').row);
      if (!seen) store.scroll(200);
      await settle();
      const before = onScreen(store);

      server.change({ ...parents, c001300: ['c000012'] });
      store.reload();
      await settle();

      expect(server.rows[store.cursor].label).toBe('c001300');
      expect(lineOf(store, 'c001300') >= 0).toBe(seen);
      if (!seen) expect(onScreen(store)).toEqual(before);
    }
  });

  it('shows the nearest parent when everything on the screen was deleted', async () => {
    const things = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`thing ${i}`, ['room']]));
    const later = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`z ${i}`, i % 3 ? [`z ${i - (i % 3)}`] : []]));
    const rest: Parents = { ...madeUpClasses(3000), home: [], room: ['home'], chair: ['room'], ...later };
    const server = new FakeOutline({ ...rest, ...things }, { exact: false });
    const store = await opened(server);
    store.scroll(rowOf(server, 'thing 50').row);
    await settle();
    expect(onScreen(store).every(name => name.startsWith('thing'))).toBe(true);

    server.change(rest);
    store.reload();
    await settle();

    expect(onScreen(store)).toContain('room');
    expect(onScreen(store)).toContain('chair');
  });

  it('never stands behind the end when the ontology became shorter', async () => {
    const parents = madeUpClasses(3000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    store.scroll(3001 - 20);
    await settle();
    const lasting = new Set(server.rows.slice(0, 2985).map(row => row.id));

    server.change(Object.fromEntries(Object.entries(parents).filter(([id]) => lasting.has(id))));
    store.reload();
    await settle();

    expect(store.visible).toBeLessThan(3001 - 10);
    expect(store.top + store.height).toBeLessThanOrEqual(store.visible);
    expect(onScreen(store)).toHaveLength(20);
  });

  it('goes on through the version on the screen until the server has the new one ready', async () => {
    const parents = madeUpClasses(5000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    const old = server.rows;
    server.change(grown(parents, 3));

    store.scroll(700);
    await settle();
    expect(onScreen(store)).toEqual(old.slice(700, 720).map(row => row.label));

    server.forgetOldVersion();
    store.scroll(1400);
    await settle();
    expect(store.info.total).toBe(5004);
    expect(onScreen(store)).toEqual(old.slice(1400, 1420).map(row => row.label));
  });

  it('keeps loading rows of the old version while the new one is read', async () => {
    const parents = madeUpClasses(5000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    server.change(grown(parents, 3));
    server.before = part => (part.startsWith('places') ? new Promise(done => { setTimeout(done, 3000); }) : undefined);
    store.reload();
    store.scroll(2000);
    await settle();

    expect(store.busy).toBe(true);
    expect(onScreen(store)).not.toContain('…');
    await vi.advanceTimersByTimeAsync(9000);
    expect(store.busy).toBe(false);
    expect(store.info.total).toBe(5004);
  });

  it('never mixes two versions when an edit lands while the new rows are read', async () => {
    const parents = madeUpClasses(3000);
    for (const keepsVersions of [true, false]) {
      const server = new FakeOutline(parents, { exact: false });
      server.keepsVersions = keepsVersions;
      const store = await opened(server);
      const versions = [server.rows];
      const edit = (extra: number) => {
        server.change(grown(parents, extra));
        versions.push(server.rows);
      };
      edit(1);
      server.before = part => { if (part.startsWith('page') && versions.length < 3) edit(versions.length); };
      store.reload();
      await vi.advanceTimersByTimeAsync(5000);

      const shown = versions.find(rows => rows.length === store.info.total)!;
      expect(shown).not.toBe(versions[0]);
      expect(onScreen(store)).toEqual(shown.slice(0, 20).map(row => row.label));
    }
  });

  it('shows an own rename or deletion at once, before the server has read everything again', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    store.change('cat', () => ({ label: 'house cat' }));
    store.change('dog', ({ flags }) => ({ flags: flags | GONE }));

    expect(onScreen(store)).toContain('house cat');
    expect(store.rows.get(rowOf(server, 'dog').row)!.flags & GONE).toBe(GONE);
    expect(store.rows.get(rowOf(server, 'owl').row)!.flags & GONE).toBe(0);
  });

  it('keeps the place when the user scrolls while the new version is read', async () => {
    const parents = madeUpClasses(5000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    server.change(grown(parents, 7));
    server.before = () => new Promise(done => { setTimeout(done, 100); });
    store.reload();
    store.scroll(100);
    await vi.advanceTimersByTimeAsync(150);
    store.scroll(200);
    const before = onScreen(store);
    await vi.advanceTimersByTimeAsync(2000);

    expect(store.info.total).toBe(5008);
    expect(onScreen(store)).toEqual(before);
  });

  it('keeps closed branches closed, and forgets the ones that are gone', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    store.toggle(store.rows.get(rowOf(server, 'cat').row)!);
    store.toggle(store.rows.get(rowOf(server, 'plant').row)!);

    const { rose, tulip, ...rest } = animals;
    expect([rose, tulip]).toEqual([['plant'], ['plant']]);
    server.change({ ...rest, ant: ['animal'], daisy: ['plant'] });
    store.reload();
    await settle();
    expect(onScreen(store)).toEqual(['Thing', 'animal', 'ant', 'bird', 'eagle', 'owl', 'cat', 'dog', 'puppy', 'plant', 'stone']);

    const { cat, lion, tiger, ...without } = rest;
    expect([cat, lion, tiger].length).toBe(3);
    server.change(without);
    store.reload();
    await settle();
    expect(store.folds.except.size).toBe(0);
  });

  it('keeps only the opened branches open when everything else is closed', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    await store.closeAll();
    store.toggle(store.rows.get(1)!);
    await settle();
    expect(onScreen(store)).toEqual(['Thing', 'animal', 'bird', 'cat', 'dog', 'plant', 'stone']);

    server.change({ ...animals, ant: ['animal'], zebra: [] });
    store.reload();
    await settle();

    expect(onScreen(store)).toEqual(['Thing', 'animal', 'ant', 'bird', 'cat', 'dog', 'plant', 'stone', 'zebra']);
  });

  it('shows a class that was just created as soon as the server knows it', async () => {
    const parents = madeUpClasses(3000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    await store.reveal({ id: 'brand new' });
    expect(store.cursor).toBe(-1);

    server.change({ ...parents, 'brand new': ['c002000'] });
    store.reload();
    await settle();

    expect(cursorName(store)).toBe('brand new');
    expect(onScreen(store)).toContain('brand new');
  });

  it('does not jump to that class any more once the user has scrolled on', async () => {
    const parents = madeUpClasses(3000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    await store.reveal({ id: 'brand new' });
    store.scroll(400);
    await settle();
    const before = onScreen(store);

    server.change({ ...parents, 'brand new': ['c002000'] });
    store.reload();
    await settle();

    expect(onScreen(store)).toEqual(before);
  });
});

describe('coming back later', () => {
  it('opens where the user left, also when the ontology changed meanwhile', async () => {
    const parents = madeUpClasses(5000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    store.scroll(3100);
    await settle();
    const before = onScreen(store);
    const first = store.rows.get(store.map.toRow(3105))!;
    store.pick(first.row);
    store.zoom(1.5);
    const place = store.close();

    server.change({ ...parents, extra: ['c000001'] });
    const again = await opened(server, place);

    expect(again.rowHeight).toBe(42);
    expect(cursorName(again)).toBe(first.label);
    expect(onScreen(again).every(name => before.includes(name))).toBe(true);
    expect(again.info.total).toBe(5002);
  });

  it('keeps the remembered place when it is closed before anything was loaded', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    store.scroll(3100);
    await settle();
    const place = store.close();

    const quick = new OutlineStore(server, () => undefined, place);
    quick.open();
    expect(quick.close()).toBe(place);
  });

  it('knows which class was selected before anything is loaded, so that it can stay where it is', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    store.pick(40);
    store.scroll(3100);
    await settle();
    const again = new OutlineStore(server, () => undefined, store.close());

    expect(again.cursorId).toBe(server.rows[40].id);
    again.resize(SCREEN);
    again.open();
    await settle();
    expect(again.top).toBe(3100);
    expect(again.cursor).toBe(40);
  });

  it('does not start again when it is closed while a second refresh is waiting', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    server.before = () => new Promise(done => { setTimeout(done, 100); });
    store.reload();
    store.reload();
    store.close();
    server.asked = [];
    await vi.advanceTimersByTimeAsync(5000);

    expect(server.asked).toEqual([]);
  });

  it('asks for nothing more once it is closed', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    store.scroll(3100);
    store.close();
    const asked = server.asked.length;
    await vi.advanceTimersByTimeAsync(5000);

    expect(server.asked.length).toBe(asked);
  });
});

describe('search', () => {
  it('steps through the matches from where the user is and starts again after the last one', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    await store.search(' O ');
    const names = store.found!.rows.map(row => server.rows[row].label);
    expect(names).toEqual(['owl', 'lion', 'dog', 'rose', 'stone']);

    const visited: Array<string | undefined> = [];
    for (let i = 0; i < 6; i++) {
      store.step(1);
      await settle();
      visited.push(cursorName(store));
    }
    expect(visited).toEqual(['owl', 'lion', 'dog', 'rose', 'stone', 'owl']);
    store.step(-1);
    await settle();
    expect(cursorName(store)).toBe('stone');
    expect(store.match).toBe(4);
  });

  it('finds and shows classes that were never loaded', async () => {
    const server = new FakeOutline(madeUpClasses(30_000), { exact: false });
    const store = await opened(server);
    await store.search('c029999');
    store.step(1);
    await settle();

    expect(cursorName(store)).toBe('c029999');
    expect(onScreen(store)).toContain('c029999');
    expect(onScreen(store)).not.toContain('…');
  });

  it('waits for the first rows when the user types or asks for the overview very early', async () => {
    const server = new FakeOutline(animals);
    const store = new OutlineStore(server, () => undefined);
    store.resize(SCREEN);
    store.open();
    void store.search('owl');
    void store.needShape();
    await settle();

    expect(server.asked.sort()).toEqual(['find owl', 'page 0-499', 'shape']);
    expect(store.found!.matches).toBe(1);
    expect(store.shape!.rows).toBe(server.rows.length);
  });

  it('searches again after a change and says so when a search fails', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    await store.search('owl');
    server.change({ ...animals, 'barn owl': ['bird'] });
    store.reload();
    await settle();
    expect(store.found!.matches).toBe(2);

    server.before = part => { if (part.startsWith('find')) throw new GraphLoadError('no'); };
    await store.search('cat');
    expect(store.searching).toBe('failed');
    expect(store.found).toBeNull();
    expect(store.problem).toBeNull();
    await store.search('');
    expect(store.searching).toBe('idle');
  });
});

describe('when the server cannot answer', () => {
  it('keeps the rows, says what is wrong and goes on after Try again', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    server.before = () => { throw new GraphLoadError('The server is busy.'); };
    store.scroll(3000);
    await settle();
    const asked = server.asked.length;
    store.scroll(3300);
    await settle();
    expect(server.asked.length).toBe(asked);
    expect(store.problem?.text).toBe('The server is busy.');

    server.before = () => undefined;
    store.retry();
    await settle();
    expect(store.problem).toBeNull();
    expect(onScreen(store)).not.toContain('…');
  });

  it('keeps showing the old rows when the newest version cannot be read', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    const before = onScreen(store);
    server.change({ ...animals, ant: ['animal'] });
    server.before = () => { throw new GraphLoadError('Your session has ended.'); };
    store.reload();
    await settle();
    expect(onScreen(store)).toEqual(before);
    expect(store.problem?.text).toBe('Your session has ended.');

    server.before = () => undefined;
    store.retry();
    await settle();
    expect(onScreen(store)).toContain('ant');
  });

  it('still shows the other old rows when only the newest version cannot be read', async () => {
    const server = new FakeOutline(madeUpClasses(5000), { exact: false });
    const store = await opened(server);
    server.change(madeUpClasses(5001));
    server.before = part => { if (part.startsWith('places')) throw new GraphLoadError('The server is busy.'); };
    store.reload();
    await settle();
    store.scroll(3000);
    await settle();

    expect(store.problem?.text).toBe('The server is busy.');
    expect(onScreen(store)).not.toContain('…');
  });

  it('tries again by itself, less and less often, until the server answers', async () => {
    const server = new FakeOutline(animals);
    const store = await opened(server);
    server.change({ ...animals, ant: ['animal'] });
    server.asked = [];
    server.before = () => { throw new GraphLoadError('The server is busy.'); };
    store.reload();
    await vi.advanceTimersByTimeAsync(35_000);
    expect(server.asked.length).toBe(3);

    server.before = () => undefined;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(store.problem).toBeNull();
    expect(onScreen(store)).toContain('ant');

    server.before = () => { throw new GraphLoadError('The server is busy.'); };
    store.reload();
    await settle();
    store.close();
    server.asked = [];
    await vi.advanceTimersByTimeAsync(600_000);
    expect(server.asked).toEqual([]);
  });

  it('gives up when the ontology has become too large', async () => {
    const server = new FakeOutline(animals);
    const tooLarge = vi.fn();
    const store = await opened(server, null, tooLarge);
    server.before = () => { throw new GraphTooLargeError('too large'); };
    store.reload();
    await settle();

    expect(tooLarge).toHaveBeenCalledTimes(1);
    expect(store.problem).toBeNull();
  });

  it('waits before it tries again when the ontology keeps changing', async () => {
    const parents = madeUpClasses(3000);
    const server = new FakeOutline(parents, { exact: false });
    const store = await opened(server);
    server.change({ ...parents, a: [] });
    server.asked = [];
    server.keepsVersions = false;
    server.before = part => { if (part.startsWith('page')) server.change(parents); };
    store.reload();
    const reads = () => server.asked.filter(part => part.startsWith('page')).length;
    await vi.advanceTimersByTimeAsync(2900);
    expect(reads()).toBe(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads()).toBeLessThan(10);

    server.before = () => undefined;
    await vi.advanceTimersByTimeAsync(31_000);
    expect(store.busy).toBe(false);
  });
});
