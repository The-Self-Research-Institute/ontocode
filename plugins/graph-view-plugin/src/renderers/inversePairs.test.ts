import { describe, expect, it } from 'vitest';
import { stackInverses } from './inversePairs';

const relation = (label: string, from: string, to: string) => ({ label, from, to, type: 'propertyRelation', metadata: { propertyIri: `#${label}` } });
const properties = [
  { id: '#hasTopping', type: 'objectProperty', metadata: { inverseOf: '#isToppingOf' } },
  { id: '#isToppingOf', type: 'objectProperty', metadata: {} }
];

describe('a property and its inverse', () => {
  it('share one line carrying both names', () => {
    const drawn = stackInverses([relation('hasTopping', 'Pizza', 'Topping'), relation('isToppingOf', 'Topping', 'Pizza')], properties);
    expect(drawn.map(e => [e.label, (e.metadata as Record<string, any>).inverseLabel])).toEqual([['hasTopping', 'isToppingOf']]);
  });

  it('pair up whichever of the two comes first', () => {
    const drawn = stackInverses([relation('isToppingOf', 'Topping', 'Pizza'), relation('hasTopping', 'Pizza', 'Topping')], properties);
    expect(drawn.map(e => e.label)).toEqual(['isToppingOf']);
  });

  it('fold the one with no classes of its own onto the one that has them', () => {
    const thing = 'http://www.w3.org/2002/07/owl#Thing__vowl__loops';
    const drawn = stackInverses([relation('isToppingOf', thing, thing), relation('hasTopping', 'Pizza', 'Topping')], properties);
    expect(drawn.map(e => [e.label, e.from, (e.metadata as Record<string, any>).inverseLabel])).toEqual([['hasTopping', 'Pizza', 'isToppingOf']]);
  });

  it('stay apart when they do not join the same two classes the opposite way', () => {
    const edges = [relation('hasTopping', 'Pizza', 'Topping'), relation('isToppingOf', 'Base', 'Pizza')];
    expect(stackInverses(edges, properties)).toEqual(edges);
  });

  it('leave unrelated properties that run both ways alone', () => {
    const edges = [relation('likes', 'A', 'B'), relation('knows', 'B', 'A')];
    expect(stackInverses(edges, properties)).toEqual(edges);
  });
});
