import { describe, expect, it, vi } from 'vitest';
import { allDrawn, allHereOffer, drawnSoFar, expandOffer, exportOffer, MOST_IN_A_DRAWING } from './expandOffer';

const large = { shown: 35, total: 51_986, hasMore: true, isNetwork: false, showList: vi.fn(), listHoldsAll: true, drawAll: vi.fn(), addMore: vi.fn() };
const labels = (situation: Partial<Parameters<typeof expandOffer>[0]> = {}) => expandOffer({ ...large, ...situation }).choices!.map(choice => choice.label);
const text = (situation: Partial<Parameters<typeof expandOffer>[0]> = {}) => expandOffer({ ...large, ...situation }).message;

describe('what Expand All offers on a large ontology', () => {
  it('says how much is shown and leads to the list first', () => {
    expect(text()).toBe('This drawing shows 35 of 51,986 classes. All of them together would be too small to read. The list shows every class.');
    expect(labels()).toEqual(['Show all in the list', 'Draw up to 500 more']);
    expandOffer(large).choices![0].run();
    expect(large.showList).toHaveBeenCalledOnce();
  });

  it('draws everything only in the Network, and only up to its limit', () => {
    expect(labels({ isNetwork: true, total: 10_000 })).toEqual(['Show all in the list', 'Draw all 10,000 here']);
    expect(labels({ isNetwork: true, total: 10_001 })).toEqual(['Show all in the list', 'Draw up to 500 more']);
    expect(labels({ total: 4077 })).toEqual(['Show all in the list', 'Draw up to 500 more']);
  });

  it('gives the new number after drawing more and keeps its buttons in place meanwhile', () => {
    const adding = expandOffer({ ...large, isAdding: true });
    expect(adding.message).toBe('Drawing more classes…');
    expect(adding.choices!.map(choice => choice.label)).toEqual(labels());
    adding.choices![1].run();
    expect(large.addMore).not.toHaveBeenCalled();
    expect(adding.choices!.map(choice => !!choice.busy)).toEqual([false, true]);
    expect(text({ added: 297, shown: 332 })).toBe('This drawing now shows 332 of 51,986 classes. Zoom or move the picture to see them.');
    expandOffer({ ...large, added: 297 }).choices![1].run();
    expect(large.addMore).toHaveBeenCalledOnce();
  });

  it('stops before a drawing becomes slow, but not in the Network', () => {
    expect(labels({ shown: MOST_IN_A_DRAWING - 1 })).toContain('Draw up to 500 more');
    expect(labels({ shown: MOST_IN_A_DRAWING })).toEqual(['Show all in the list']);
    expect(text({ shown: 1605, added: 254 })).toContain('This drawing now shows 1,605 of 51,986 classes. More would be slow');
    expect(labels({ shown: MOST_IN_A_DRAWING, isNetwork: true })).toContain('Draw up to 500 more');
  });

  it('says when no branch is left to open, and only then takes the button away', () => {
    expect(text({ added: 297, shown: 332, hasMore: false })).toBe('This drawing now shows 332 of 51,986 classes. Every branch here is open. The list shows every class.');
    expect(labels({ hasMore: false })).toEqual(['Show all in the list']);
    expect(labels({ added: 0 })).toEqual(['Show all in the list', 'Draw up to 500 more']);
    expect(text({ hasMore: false, showList: undefined })).toContain('Every branch here is open. Search for a name to see another one.');
  });

  it('does not offer what is done when every class is drawn', () => {
    const done = expandOffer({ ...large, total: 2402, shown: 2402, added: 380, hasMore: false });
    expect(done).toEqual({ type: 'success', message: 'All 2,402 classes are drawn now. Zoom or move the picture to see them.' });
    expect(expandOffer({ ...large, total: 2402, shown: 2402, isAdding: true }).message).toBe('Drawing more classes…');
  });

  it('promises every class only when the list has them all', () => {
    expect(text({ total: 2_700_000, listHoldsAll: false })).toContain('The list shows more of them.');
    expect(labels({ total: 2_700_000, listHoldsAll: false })).toEqual(['Show the list', 'Draw up to 500 more']);
  });

  it('points to a click or the search where there is no list', () => {
    expect(labels({ showList: undefined })).toEqual(['Draw up to 500 more']);
    expect(text({ showList: undefined })).toContain('Double-click a class to see what is below it, or search for a name.');
  });

  it('says once after Fit to Screen that this is not everything', () => {
    expect(drawnSoFar(35, 51_986).message).toBe('This picture has 35 of the 51,986 classes. Press “Show more” to see how to get the others.');
  });
});

describe('what Expand All offers on a smaller ontology with many nodes', () => {
  const offer = (total: number) => allHereOffer({ shown: 35, total, showInNetwork: vi.fn(), drawAll: vi.fn() });

  it('leads to the Network and still draws everything here while that takes a few seconds', () => {
    expect(offer(9301).message).toContain('This drawing shows 35 of 9,301 nodes. All of them together would be slow and too small to read here.');
    expect(offer(9301).choices!.map(choice => choice.label)).toEqual(['Show all in the Network']);
    expect(offer(2098).choices!.map(choice => choice.label)).toEqual(['Show all in the Network', 'Draw all 2,098 here']);
  });

  it('does not lead to the Network where the browser cannot draw it', () => {
    const without = (total: number) => allHereOffer({ shown: 35, total, drawAll: vi.fn() }).choices!.map(choice => choice.label);
    expect(without(2098)).toEqual(['Draw all 2,098 here']);
    expect(without(9301)).toEqual([]);
  });

  it('says how to read a full picture', () => {
    expect(allDrawn(2098).message).toBe('All 2,098 nodes are drawn now. Zoom in to read them, or press Collapse All and open only what you need.');
  });
});

describe('the question before an export', () => {
  it('names the limit only when it matters', () => {
    expect(exportOffer(51_986, () => undefined).message).toContain('Only the first 10,000 can be exported');
    expect(exportOffer(4077, () => undefined).message).toBe('This ontology has 4,077 classes. Exporting them all can take a while.');
  });
});
