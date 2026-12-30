import { describe, expect, it } from 'vitest';
import { bestFirst } from './FindClass';

const found = (...labels: string[]) => labels.map(label => ({ id: label, label }));

describe('finding a class', () => {
  it('puts the exact name first, then names that start with it', () => {
    const order = bestFirst(found('amine binding', 'binding site', 'binding'), 'Binding').map(f => f.label);
    expect(order).toEqual(['binding', 'binding site', 'amine binding']);
  });

  it('keeps the list short', () => {
    expect(bestFirst(found(...'abcdefghijkl'.split('').map(c => `x ${c}`)), 'x')).toHaveLength(8);
  });
});
