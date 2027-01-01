import { describe, expect, it } from 'vitest';
import { linesOfName } from './nameLines';

describe('a long name in a small box', () => {
  it('goes on in the next line between two words', () => {
    expect(linesOfName('anoikis', [16, 18])).toEqual(['anoikis']);
    expect(linesOfName('glial cell apoptotic process', [16, 18])).toEqual(['glial cell', 'apoptotic process']);
    expect(linesOfName('biological_process', [16, 18])).toEqual(['biological', 'process']);
  });

  it('is cut only in the last line', () => {
    const lines = linesOfName('apoptotic process involved in blood vessel morphogenesis', [18, 21]);
    expect(lines).toEqual(['apoptotic process', 'involved in blood..']);
    expect(lines.every((line, i) => line.length <= [18, 21][i])).toBe(true);
  });

  it('breaks a word that is longer than a line', () => {
    expect(linesOfName('glycosylphosphatidylinositol', [10, 10, 10])).toEqual(['glycosylp-', 'hosphatid-', 'ylinositol']);
    expect(linesOfName('glycosylphosphatidylinositol', [20, 20])).toEqual(['glycosylphosphatidy-', 'linositol']);
  });

  it('is never empty', () => {
    expect(linesOfName('', [10])).toEqual(['']);
    expect(linesOfName(' ', [10, 10])).toEqual([' ']);
  });
});
