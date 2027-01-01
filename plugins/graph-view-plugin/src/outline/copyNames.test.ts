import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codeOf, namesAsText, saidAfterCopying } from './copyNames';
import { FakeOutline } from './fakeOutline';
import { OutlineStore } from './outlineStore';

const OBO = 'http://purl.obolibrary.org/obo/';

describe('copying names', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const settle = () => vi.advanceTimersByTimeAsync(400);
  const parents = { [`${OBO}GO_1`]: [], [`${OBO}GO_2`]: [`${OBO}GO_1`], 'http://x/y#Three': [`${OBO}GO_1`, `${OBO}GO_2`], other: [] };
  const labels = { [`${OBO}GO_1`]: 'cell death', [`${OBO}GO_2`]: 'apoptotic\n process', 'http://x/y#Three': 'ferroptosis', other: 'other' };

  async function opened(write: ((text: string) => Promise<void>) | null, server = new FakeOutline(parents, { labels })) {
    vi.stubGlobal('navigator', write ? { clipboard: { writeText: write } } : {});
    const store = new OutlineStore(server, () => undefined);
    store.resize(560);
    store.open();
    await settle();
    return { store, server, row: store.rows.find({ id: `${OBO}GO_1` })! };
  }

  it('writes a code the way researchers write it and leaves other addresses alone', () => {
    expect(codeOf(`${OBO}GO_0006915`)).toBe('GO:0006915');
    expect(codeOf('http://x/y#Three')).toBe('http://x/y#Three');
  });

  it('copies the class and everything below it, each once, as two columns', async () => {
    const copied: string[] = [];
    const { store, row } = await opened(async text => { copied.push(text); });
    await store.copyNames(row);
    expect(copied).toEqual(['cell death\tGO:1\napoptotic process\tGO:2\nferroptosis\thttp://x/y#Three']);
    expect(store.said).toBe('3 names copied. Paste them into a spreadsheet or a text.');
    await vi.advanceTimersByTimeAsync(6100);
    expect(store.said).toBe('');
  });

  it.each([['refuses', async () => { throw new Error('not allowed'); }], ['has no clipboard', null]])('says so when the browser %s, and when the server fails', async (_, write) => {
    const { store, row, server } = await opened(write);
    await store.copyNames(row);
    expect(store.said).toBe('Nothing was copied. The browser does not allow it on this page.');
    server.before = () => { throw new Error('offline'); };
    await store.copyNames(row);
    expect(store.said).toBe('The names could not be copied. Please try again.');
    expect(store.problem).toBeNull();
  });

  it('never calls a cut list complete', () => {
    expect(saidAfterCopying({ classes: 60_000, ids: Array(50_000).fill('a'), labels: [] })).toBe('50,001 names copied. This branch has 60,001, which is too many to copy at once.');
    expect(namesAsText({ id: 'a', label: 'A' } as any, { classes: 0, ids: [], labels: [] })).toBe('A\ta');
  });
});
