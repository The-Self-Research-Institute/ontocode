import { describe, expect, it } from 'vitest';
import { keyLines } from './VowlKey';

describe('the VOWL key', () => {
  it('explains only the lines that are on screen', () => {
    const lines = keyLines([{ type: 'restriction' }, { type: 'subClassOf' }, { type: 'subClassOf' }]);
    expect(lines.map(line => line.type)).toEqual(['subClassOf', 'restriction']);
  });

  it('has nothing to explain for an empty drawing', () => {
    expect(keyLines([])).toEqual([]);
  });
});
