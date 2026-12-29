import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphLoadError } from '../services/graphLoad';
import { FakeOutline, madeUpClasses, type Parents } from './fakeOutline';
import { OutlineStore } from './outlineStore';
import { isInView } from './pins';

const settle = (ms = 400) => vi.advanceTimersByTimeAsync(ms);
const after = (ms: number) => () => new Promise<void>(resolve => { setTimeout(resolve, ms); });
const cursorName = (store: OutlineStore) => store.rows.get(store.cursor)?.label;
const rowOf = (server: FakeOutline, label: string) => server.rows.find(row => row.label === label)!;
const cursorIsInView = (store: OutlineStore) =>
  isInView(store.map.toVisible(store.cursor), store.rows.get(store.cursor)!.depth, store.top, store.height);

let classes: Parents;
let server: FakeOutline;
let store: OutlineStore;
const withTwoMore = (): Parents => ({ ...classes, a1: [], a2: [] });

beforeEach(async () => {
  vi.useFakeTimers();
  classes = madeUpClasses(5000);
  server = new FakeOutline(classes, { exact: false });
  store = new OutlineStore(server, () => undefined);
  store.resize(560);
  store.open();
  await settle();
});
afterEach(() => { vi.useRealTimers(); });

const farName = () => server.rows[3000].label;

describe('when a change arrives in the middle of something', () => {
  it('still goes to the match when the server has moved on to a newer version', async () => {
    const name = farName();
    await store.search(name);
    await settle();
    server.change(withTwoMore());
    server.forgetOldVersion();
    store.step(1);
    await settle();

    expect(cursorName(store)).toBe(name);
    expect(cursorIsInView(store)).toBe(true);
  });

  it('still goes to the match when a refresh starts while its rows are loading', async () => {
    const name = farName();
    await store.search(name);
    await settle();
    server.before = after(100);
    store.step(1);
    await settle(50);
    server.change(withTwoMore());
    store.reload();
    await settle(3000);

    expect(cursorName(store)).toBe(name);
    expect(cursorIsInView(store)).toBe(true);
  });

  it('keeps the selected class through several changes, also when it is far off the screen', async () => {
    await store.showRow(5);
    const name = cursorName(store);
    store.scroll(3000);
    await settle();
    const top = store.top;
    for (const extra of ['zz1', 'zz2', 'zz3']) {
      classes = { ...classes, [extra]: [] };
      server.change(classes);
      store.reload();
      await settle();
    }

    expect(cursorName(store)).toBe(name);
    expect(store.cursorId).toBe(server.rows[store.cursor].id);
    expect(Math.abs(store.top - top)).toBeLessThan(5);
  });

  it('highlights no matches of the old version', async () => {
    await store.search(farName());
    await settle();
    server.before = part => (part.startsWith('find') ? after(5000)() : undefined);
    server.change(withTwoMore());
    store.reload();
    await settle();
    expect(store.found).toBeNull();
    expect(store.searching).toBe('searching');

    const name = server.rows[store.cursor]?.label;
    store.step(1);
    expect(server.rows[store.cursor]?.label).toBe(name);
    await settle(6000);
    expect(cursorName(store)).toContain(farNameOf(store));
  });

  it('applies a refresh although an arrow key is held down, without flooding the server', async () => {
    server.before = after(30);
    server.change(withTwoMore());
    server.asked = [];
    store.reload();
    for (let i = 0; i < 100; i++) {
      store.moveTo(store.map.toVisible(store.cursor) + 1);
      await settle(30);
    }
    expect(store.info.classes).toBe(5002);
    expect(server.asked.length).toBeLessThan(40);
  });

  it('loads rows again after a refresh although one request failed during it', async () => {
    server.change(withTwoMore());
    let failed = false;
    server.before = async part => {
      await after(50)();
      if (failed || !store.busy || !part.startsWith('page')) return;
      failed = true;
      throw new GraphLoadError('hiccup');
    };
    store.scroll(1200);
    store.reload();
    await settle(20_000);
    store.scroll(2600);
    await settle(1000);

    expect(failed).toBe(true);
    expect(store.problem).toBeNull();
    expect(store.rows.get(store.map.toRow(2605))).toBeTruthy();
  });

  it('closes all branches although a refresh came in between, and after a failure on Try again', async () => {
    server.before = after(50);
    void store.closeAll();
    await settle(5);
    server.change(withTwoMore());
    store.reload();
    await settle(3000);
    expect(store.visible).toBe(store.info.topCount + 1);

    store.openAll();
    store.shape = null;
    server.before = part => { if (part.startsWith('shape')) throw new GraphLoadError('no'); };
    await store.closeAll();
    server.before = () => undefined;
    store.retry();
    await settle();
    expect(store.visible).toBe(store.info.topCount + 1);
  });

  it('does not say it is searching when the refresh has failed', async () => {
    server.before = part => (part.startsWith('find') ? after(500)() : undefined);
    void store.search('class');
    await settle(50);
    server.before = () => { throw new GraphLoadError('down'); };
    store.reload();
    await settle(50);

    expect(store.searching).toBe('failed');
  });
});

const farNameOf = (opened: OutlineStore) => opened.rows.get(opened.found!.rows[0])!.label;

describe('when the user is quicker than the server', () => {
  it('keeps the selected class on the screen when a message makes the list lower', async () => {
    store.moveTo(store.visible - 1);
    await settle();
    const last = cursorName(store);
    for (const pixels of [480, 520, 505, 560]) {
      store.resize(pixels);
      await settle();
      expect(cursorName(store)).toBe(last);
      expect(cursorIsInView(store)).toBe(true);
    }

    store.moveTo(3);
    await settle();
    store.scroll(2000);
    store.resize(480);
    expect(store.top).toBe(2000);
  });

  it('goes to a class that was only just created as soon as the update is done', async () => {
    server.change({ ...classes, 'brand new': [] });
    server.before = part => (part.startsWith('find') ? undefined : after(1000)());
    store.reload();
    await store.search('brand new');
    store.step(1);
    await settle();
    expect(store.found?.matches).toBe(0);
    expect(store.seeksInUpdate).toBe(true);

    await settle(5000);
    expect(store.seeksInUpdate).toBe(false);
    expect(cursorName(store)).toBe('brand new');
  });

  it('says that there is no such class once the update is done', async () => {
    server.change(withTwoMore());
    server.before = part => (part.startsWith('find') ? undefined : after(1000)());
    store.reload();
    await store.search('no such class');
    store.step(1);
    await settle();
    expect(store.seeksInUpdate).toBe(true);

    await settle(5000);
    expect(store.seeksInUpdate).toBe(false);
    expect(store.seeking).toBe(false);
    expect(store.found?.matches).toBe(0);
  });

  it('goes to the match of the new text when Enter comes before the answer', async () => {
    const [first, second] = [server.rows[1500].label, server.rows[3500].label];
    await store.search(first);
    store.step(1);
    await settle();
    expect(cursorName(store)).toBe(first);
    server.before = after(200);
    void store.search(second);
    store.step(1);
    expect(store.seeking).toBe(true);
    expect(cursorName(store)).toBe(first);
    await settle(1000);

    expect(store.seeking).toBe(false);
    expect(cursorName(store)).toBe(second);
  });

  it('stays with the class the user clicked when a slow answer arrives', async () => {
    const wanted = server.rows[3000].id;
    server.before = after(200);
    void store.reveal({ id: wanted });
    await settle(50);
    store.pick(4);
    await settle(1000);

    expect(store.cursor).toBe(4);
    expect(store.top).toBe(0);
  });

  it('forgets a class that was wanted when the user goes to a top class', async () => {
    server.before = after(100);
    server.change(withTwoMore());
    store.reload();
    void store.reveal({ id: server.rows[3000].id });
    const top = rowOf(server, 'a1').row;
    store.goTo(top);
    const before = store.cursor;
    await settle(3000);

    expect(store.cursor).toBe(before);
  });

  it('leaves room for the pinned parents when Page Up lands on rows that are not loaded', async () => {
    const deep: Parents = { l0: [] };
    for (let i = 1; i < 9; i++) deep[`l${i}`] = [`l${i - 1}`];
    for (let i = 0; i < 6000; i++) deep[`m${String(i).padStart(4, '0')}`] = ['l8'];
    server.change(deep);
    store.reload();
    await settle(3000);
    store.scroll(5000);
    await settle();
    store.pick(store.map.toRow(5010));
    server.before = after(1500);
    for (let i = 0; i < 70; i++) store.moveTo(store.map.toVisible(store.cursor) - 19);
    expect(store.rows.get(store.cursor)).toBeUndefined();
    await settle(10_000);

    expect(store.rows.get(store.cursor)?.depth).toBe(10);
    expect(cursorIsInView(store)).toBe(true);
  });
});

describe('when the server does not answer a refresh', () => {
  const never = (_part: string, signal: AbortSignal) => new Promise<void>((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });

  it('starts again at once when the user asks, and keeps the rows until then', async () => {
    server.before = never;
    store.reload();
    await settle();
    server.before = () => undefined;
    server.change(withTwoMore());

    store.reload();
    await settle();
    expect(store.busy).toBe(true);
    expect(store.info.total).toBe(5001);

    store.reload(true);
    await settle();
    expect(store.busy).toBe(false);
    expect(store.problem).toBeNull();
    expect(store.info.total).toBe(5003);
  });
});
