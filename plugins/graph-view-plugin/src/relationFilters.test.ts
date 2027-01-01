import { describe, expect, it } from 'vitest';
import { filtersForPanel, filtersFromPanel, filtersFromSaved, filtersToSave, isRelationShown } from './relationFilters';
import type { EdgeType, GraphFilters } from './types';

const start: GraphFilters = { nodeTypes: new Set(['class']), edgeTypes: new Set<EdgeType>(['subClassOf']) };
const toggle = (filters: GraphFilters, inVowl: boolean, type: EdgeType = 'restriction') => {
  const panel = filtersForPanel(filters, inVowl);
  const edgeTypes = new Set(panel.edgeTypes);
  if (!edgeTypes.delete(type)) edgeTypes.add(type);
  return filtersFromPanel(filters, { ...panel, edgeTypes }, inVowl);
};
const ticked = (filters: GraphFilters, inVowl: boolean) => filtersForPanel(filters, inVowl).edgeTypes.has('restriction');

describe('the Restriction checkbox', () => {
  it('starts ticked in VOWL, where rules are drawn, and unticked elsewhere, where they are not', () => {
    for (const inVowl of [true, false]) {
      expect(ticked(start, inVowl)).toBe(inVowl);
      expect(isRelationShown(start, 'restriction', inVowl)).toBe(inVowl);
    }
  });

  it('hides and shows the rules in VOWL', () => {
    const off = toggle(start, true);
    expect(ticked(off, true)).toBe(false);
    expect(isRelationShown(off, 'restriction', true)).toBe(false);
    expect(isRelationShown(toggle(off, true), 'restriction', true)).toBe(true);
  });

  it('leaves Network and Tree as they were when it is used in VOWL, and the other way round', () => {
    const off = toggle(start, true);
    expect(off.edgeTypes).toEqual(start.edgeTypes);
    const both = toggle(off, false);
    expect(isRelationShown(both, 'restriction', false)).toBe(true);
    expect(isRelationShown(both, 'restriction', true)).toBe(false);
  });

  it('does not change when another checkbox is used', () => {
    const other = toggle(start, true, 'subClassOf');
    expect(isRelationShown(other, 'subClassOf', true)).toBe(false);
    expect(isRelationShown(other, 'restriction', true)).toBe(true);
    expect(isRelationShown(other, 'restriction', false)).toBe(false);
  });

  it('is kept in a saved view, and a view saved earlier still shows the rules', () => {
    const off = toggle(start, true);
    const saved = JSON.parse(JSON.stringify(filtersToSave(off)));
    expect(isRelationShown(filtersFromSaved(start, saved), 'restriction', true)).toBe(false);
    const { restrictionsInVowl, ...earlier } = saved;
    expect(restrictionsInVowl).toBe(false);
    expect(isRelationShown(filtersFromSaved(off, earlier), 'restriction', true)).toBe(true);
  });
});
