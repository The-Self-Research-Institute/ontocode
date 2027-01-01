import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeOutline } from './fakeOutline';
import { countOf, nextFrom, placeOf, reasonFor, rowOf } from './matches';
import { OutlineStore } from './outlineStore';

const walk = (found: Parameters<typeof rowOf>[0], count: number) => Array.from({ length: count }, (_, i) => rowOf(found, i));

describe('the order of search matches', () => {
  it('starts with the best names in their order and then goes down the list once', () => {
    const found = { matches: 5, rows: [2, 4, 6, 8, 9], first: [9, 4] };
    expect(walk(found, 6)).toEqual([9, 4, 2, 6, 8, 9]);
    expect(rowOf(found, -1)).toBe(8);
    expect(walk(found, 5).map(row => placeOf(found, row))).toEqual([0, 1, 2, 3, 4]);
    expect(placeOf(found, 5)).toBe(-1);
  });

  it('keeps a best name whose row was not among those sent', () => {
    const found = { matches: 90, rows: [1, 2, 3], first: [50] };
    expect(walk(found, 5)).toEqual([50, 1, 2, 3, 50]);
    expect(walk(found, 4).map(row => placeOf(found, row))).toEqual([0, 1, 2, 3]);
  });

  it('goes down the list when the server names no best one', () => {
    expect(walk({ matches: 3, rows: [1, 5, 7], first: [] }, 4)).toEqual([1, 5, 7, 1]);
    expect(placeOf({ matches: 3, rows: [1, 5, 7] }, 7)).toBe(2);
  });

  it('agrees with a plain list for every mix of rows and best names in any order', () => {
    for (let mix = 0; mix < 3 ** 6; mix++) {
      const kinds = Array.from({ length: 6 }, (_, i) => Math.floor(mix / 3 ** i) % 3);
      const rows = kinds.flatMap((kind, i) => (kind > 0 ? [i * 2 + 1] : []));
      const upwards = kinds.flatMap((kind, i) => (kind > 1 ? [i * 2 + 1] : []));
      if (rows.length === 0) continue;
      for (const [sent, first] of [[rows, upwards], [rows.slice(0, 2), upwards], [rows, [...upwards].reverse()], [rows, [...upwards.slice(1), ...upwards.slice(0, 1)]]]) {
        const found = { matches: rows.length, rows: sent, first };
        const list = [...first, ...sent.filter(row => !first.includes(row))];
        expect(countOf(found)).toBe(list.length);
        expect(walk(found, list.length + 1)).toEqual([...list, list[0]]);
        for (let row = 0; row <= 13; row++) {
          expect(placeOf(found, row)).toBe(list.indexOf(row));
          expect(rowOf(found, nextFrom(found, row, 1))).toBe(sent.find(at => at >= row) ?? list[0]);
          expect(rowOf(found, nextFrom(found, row, -1))).toBe([...sent].reverse().find(at => at < row) ?? list[list.length - 1]);
        }
      }
    }
  });
});

describe('why a class was found', () => {
  const found = { matches: 2, rows: [3, 8], first: [8] };

  it('says nothing when the typed text is in the name', () => {
    expect(reasonFor(found, -1, undefined, 'death')).toBeNull();
    expect(reasonFor(found, 0, 'cell death', 'death')).toBeNull();
  });

  it('names the other name under which a class was found', () => {
    const called = { ...found, called: ['cell suicide'] };
    expect(reasonFor(called, -1, undefined, 'suicide')).toBe('“cell suicide” is another name of a class in this list. Press Enter to go to it.');
    expect(reasonFor(called, 0, 'apoptotic process', 'suicide')).toBe('“cell suicide” is another name of “apoptotic process”.');
    expect(reasonFor(called, 1, 'suicide watch', 'suicide')).toBeNull();
  });

  it('says that the words are in another order or spelled almost the same', () => {
    expect(reasonFor({ ...found, by: 'words' }, 0, 'DNA repair', 'repair DNA')).toBe('No name contains “repair DNA”. These have all of its words.');
    expect(reasonFor({ ...found, by: 'spelling', called: ['citric acid cycle'] }, 0, 'tricarboxylic acid cycle', 'citrc acid cycle'))
      .toBe('No name contains “citrc acid cycle”. These are spelled almost like it. “citric acid cycle” is another name of “tricarboxylic acid cycle”.');
  });

  it('speaks of one class when only one was found', () => {
    const one = { matches: 1, rows: [3], first: [] };
    expect(reasonFor({ ...one, by: 'words' }, 0, 'DNA repair', 'repair DNA')).toBe('No name contains “repair DNA”. This one has all of its words.');
    expect(reasonFor({ ...one, by: 'spelling' }, 0, 'nucleus', 'nuclius')).toBe('No name contains “nuclius”. This one is spelled almost like it.');
  });

  it('gives a hint when nothing was found', () => {
    expect(reasonFor({ matches: 0, rows: [], first: [] }, -1, undefined, 'xyz')).toBe('Check the spelling, or try one word of the name.');
    expect(reasonFor({ matches: 0, rows: [], first: [], namesLeftOut: true }, -1, undefined, 'xyz')).toContain('too large to search all of its other names');
  });
});

describe('stepping through the matches', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const settle = () => vi.advanceTimersByTimeAsync(400);
  const server = new FakeOutline({ 'a lung disease': [], 'b lung disease': [], 'c other': [], 'lung disease': [], 'lung disease 2': [], ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`x ${i + 10}`, []])), 'z lung disease': [] });
  const rowNamed = (name: string) => server.rows.find(row => row.label === name)!.row;

  async function searching(text: string) {
    const store = new OutlineStore(server, () => undefined);
    store.resize(560);
    store.open();
    await settle();
    await store.search(text);
    const step = async (by: 1 | -1 = 1) => {
      store.step(by);
      await settle();
      return `${store.match + 1} ${store.rows.get(store.cursor)?.label}`;
    };
    return { store, step };
  }

  it('goes to the class with exactly that name first and then through the others', async () => {
    const { step } = await searching('Lung disease');
    const visited = [];
    for (let i = 0; i < 6; i++) visited.push(await step());
    expect(visited).toEqual(['1 lung disease', '2 a lung disease', '3 b lung disease', '4 lung disease 2', '5 z lung disease', '1 lung disease']);
    expect(await step(-1)).toBe('5 z lung disease');
  });

  it('goes on from where the user is once the exact name has been shown', async () => {
    const { store, step } = await searching('lung disease');
    await step();
    store.goTo(rowNamed('x 60'));
    await settle();
    store.pick(rowNamed('x 65'));
    expect(await step()).toBe('5 z lung disease');
  });

  it('goes on from the class the user clicked, up and down, as long as it is on the screen', async () => {
    const { store, step } = await searching('lung disease');
    await step();
    store.goTo(1);
    await settle();
    store.pick(rowNamed('c other'));
    expect(await step()).toBe('1 lung disease');
    store.goTo(1);
    await settle();
    store.pick(rowNamed('c other'));
    expect(await step(-1)).toBe('3 b lung disease');
  });

  it('goes to the exact name first even when the class selected before also fits the new text', async () => {
    const { store, step } = await searching('a lung');
    expect(await step()).toBe('1 a lung disease');
    await store.search('lung disease');
    expect(await step()).toBe('1 lung disease');
    await store.search('');
    await store.search('lung disease');
    expect(await step()).toBe('1 lung disease');
  });

  it('shows the class it goes to directly under its own parents', async () => {
    const parents = { ...Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`x ${i + 10}`, i % 8 ? [`x ${i + 10 - (i % 8)}`] : []])), organ: [], kidney: ['organ'], 'left kidney': ['kidney'] };
    const store = new OutlineStore(new FakeOutline(parents), () => undefined);
    store.resize(560);
    store.open();
    await settle();
    await store.search('x 57');
    store.step(1);
    await settle();
    const { first, last, spare } = store.pins();
    expect([...first, ...last].map(row => row.label)).toEqual(['Thing', 'x 50']);
    expect(spare).toBe(0);
    expect(store.map.toVisible(store.cursor)).toBe(store.top + 2);
  });

  it('goes to the exact name again when the user searches again', async () => {
    const { store, step } = await searching('lung disease');
    await step();
    await step();
    await store.search('x 65');
    expect(await step()).toBe('1 x 65');
    await store.search('lung disease');
    expect(await step()).toBe('1 lung disease');
  });
});
