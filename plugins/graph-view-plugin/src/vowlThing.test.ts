import { describe, expect, it } from 'vitest';
import { applyVowlTransform, isThingIri, vowlOriginalNodeId } from './vowlTransform';

const THING = 'http://www.w3.org/2002/07/owl#Thing';
const node = (id: string) => ({ id, label: id, type: 'class' }) as any;
const relation = (id: string, from: string, to: string) => ({ id, from, to, type: 'propertyRelation', label: id }) as any;

describe('Thing in the VOWL drawing', () => {
  it('draws one Thing for all the relations that do not name their classes', () => {
    const { nodes, edges } = applyVowlTransform(
      [node(THING)],
      [relation('part of', THING, THING), relation('regulates', THING, THING), relation('occurs in', THING, THING)]
    );
    const things = nodes.filter(n => isThingIri(vowlOriginalNodeId(n.id)));
    expect(things).toHaveLength(1);
    expect(edges.every(e => e.from === things[0].id && e.to === things[0].id)).toBe(true);
  });

  it('counts them in one loop when there are too many names to read', () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => relation(`r${i}`, THING, THING));
    expect(applyVowlTransform([node(THING)], many(12)).edges).toHaveLength(12);
    const { edges } = applyVowlTransform([node(THING)], many(300));
    expect(edges.map(e => e.label)).toEqual(['300 relations that fit any class']);
  });

  it('keeps a separate Thing beside each class it is related to', () => {
    const { nodes } = applyVowlTransform(
      [node(THING), node('cell'), node('organ')],
      [relation('in', 'cell', THING), relation('of', 'organ', THING)]
    );
    expect(nodes.filter(n => isThingIri(vowlOriginalNodeId(n.id)))).toHaveLength(2);
  });
});
