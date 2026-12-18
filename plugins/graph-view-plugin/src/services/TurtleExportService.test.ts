import { describe, expect, it } from 'vitest';
import { Parser } from 'n3';
import type { Quad } from 'n3';
import type { OntologyEdge, OntologyNode } from '../types';
import { buildTurtle, TurtleExportInput } from './TurtleExportService';

const P = 'http://ex.org/p#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL = 'http://www.w3.org/2002/07/owl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const THING = OWL + 'Thing';

const cls = (name: string, extra: Partial<OntologyNode> = {}): OntologyNode => ({ id: P + name, label: name, type: 'class', ...extra });
const ind = (name: string): OntologyNode => ({ id: P + name, label: name, type: 'individual' });
const group = (id: string, setOperator: string, axiomType: string, ownerClass: string): OntologyNode => ({
  id, label: '', type: 'setOperator', metadata: { setOperator, axiomType, ownerClass }
});
const edge = (from: string, to: string, type: OntologyEdge['type'], metadata?: Record<string, unknown>, label = ''): OntologyEdge => ({
  id: `${from}-${type}-${to}-${label}-${JSON.stringify(metadata || {})}`, from, to, type, label, metadata
});
const relation = (from: string, to: string, prop: string, propertyType = 'objectProperty', extra: Record<string, unknown> = {}) =>
  edge(from, to, 'propertyRelation', { propertyIri: P + prop, propertyType, ...extra }, prop);

async function run(partial: Partial<TurtleExportInput> & { shownNodes: OntologyNode[] }) {
  const input: TurtleExportInput = {
    shownEdges: [],
    allNodes: partial.shownNodes,
    allEdges: partial.shownEdges || [],
    ...partial
  };
  const text = await buildTurtle(input);
  const quads: Quad[] = new Parser().parse(text);
  const has = (s: string, p: string, o: string) => quads.some(q => q.subject.value === s && q.predicate.value === p && q.object.value === o);
  const objectsOf = (s: string, p: string) => quads.filter(q => q.subject.value === s && q.predicate.value === p).map(q => q.object);
  return { text, quads, has, objectsOf };
}

describe('buildTurtle', () => {
  it('writes every header annotation with its full property, language and link type', async () => {
    const DCT = 'http://purl.org/dc/terms/';
    const { quads, has } = await run({
      shownNodes: [],
      header: {
        iri: 'http://ex.org/p', title: 'Example', version: '1.0',
        annotationRows: [
          { property: DCT + 'title', value: 'Example', language: 'en', iri: false },
          { property: DCT + 'creator', value: 'Team', language: 'en', iri: false },
          { property: DCT + 'license', value: 'https://creativecommons.org/licenses/by/4.0/', iri: true },
          { property: OWL + 'versionInfo', value: '1.0', iri: false },
          { property: 'http://www.w3.org/2004/02/skos/core#altLabel', value: 'Ex', language: 'en', iri: false }
        ]
      }
    });
    const header = quads.filter(q => q.subject.value === 'http://ex.org/p' && q.predicate.value !== RDF_TYPE);
    expect(header).toHaveLength(5);
    expect(has('http://ex.org/p', DCT + 'license', 'https://creativecommons.org/licenses/by/4.0/')).toBe(true);
    expect(header.find(q => q.predicate.value === DCT + 'license')?.object.termType).toBe('NamedNode');
    const creator = header.find(q => q.predicate.value === DCT + 'creator')?.object as { value: string; language: string };
    expect(creator.value).toBe('Team');
    expect(creator.language).toBe('en');
  });

  it('uses the project prefixes to shorten names', async () => {
    const { text, has } = await run({
      shownNodes: [{ id: 'https://w3id.org/peo/Air', label: 'Air', type: 'class' }],
      header: { iri: 'https://w3id.org/peo/ontology', prefixes: { peo: 'https://w3id.org/peo/', owl: 'http://wrong.org/', 'bad prefix': 'https://x.org/' } }
    });
    expect(text).toContain('@prefix peo: <https://w3id.org/peo/>');
    expect(text).toContain('peo:Air');
    expect(text).not.toContain('bad prefix');
    expect(text).toContain('@prefix owl: <http://www.w3.org/2002/07/owl#>');
    expect(has('https://w3id.org/peo/Air', RDF_TYPE, OWL + 'Class')).toBe(true);
  });

  it('writes the ontology header, classes, real labels and comments as valid Turtle', async () => {
    const { has, text } = await run({
      shownNodes: [cls('Pizza', { label: 'Pizza', description: 'Food' }), cls('Topping', { label: 'Pizza topping' })],
      header: { iri: 'http://ex.org/p', title: 'Example', titleLanguage: 'en', version: '1.0' }
    });
    expect(has('http://ex.org/p', RDF_TYPE, OWL + 'Ontology')).toBe(true);
    expect(has('http://ex.org/p', OWL + 'versionInfo', '1.0')).toBe(true);
    expect(has(P + 'Pizza', RDF_TYPE, OWL + 'Class')).toBe(true);
    expect(has(P + 'Pizza', RDFS + 'comment', 'Food')).toBe(true);
    expect(has(P + 'Pizza', RDFS + 'label', 'Pizza')).toBe(false);
    expect(has(P + 'Topping', RDFS + 'label', 'Pizza topping')).toBe(true);
    expect(text).toContain('@prefix : <http://ex.org/p#>');
  });

  it('writes shown subclass lines and skips Thing and hidden classes', async () => {
    const { has } = await run({
      shownNodes: [cls('A'), cls('B')],
      shownEdges: [edge(P + 'A', P + 'B', 'subClassOf'), edge(P + 'B', THING, 'subClassOf'), edge(P + 'A', P + 'Hidden', 'subClassOf')]
    });
    expect(has(P + 'A', RDFS + 'subClassOf', P + 'B')).toBe(true);
    expect(has(P + 'B', RDFS + 'subClassOf', THING)).toBe(false);
    expect(has(P + 'A', RDFS + 'subClassOf', P + 'Hidden')).toBe(false);
  });

  it('writes an AND definition only as subclass of each member, never as equivalent', async () => {
    const nodes = [cls('Pizza'), cls('VegetarianPizza'), group('_:g', 'intersection', 'equivalentClass', P + 'VegetarianPizza')];
    const { has, quads } = await run({
      shownNodes: nodes,
      allEdges: [edge('_:g', P + 'Pizza', 'operand')]
    });
    expect(has(P + 'VegetarianPizza', RDFS + 'subClassOf', P + 'Pizza')).toBe(true);
    expect(quads.some(q => q.predicate.value === OWL + 'equivalentClass')).toBe(false);
    expect(quads.some(q => q.predicate.value === OWL + 'intersectionOf')).toBe(false);
  });

  it('writes an OR definition only as each member being a subclass of the class', async () => {
    const nodes = [cls('Food'), cls('Pizza'), cls('Pasta'), cls('Meal'),
      group('_:u', 'union', 'equivalentClass', P + 'Food'), group('_:v', 'union', 'subClassOf', P + 'Meal')];
    const { has, quads } = await run({
      shownNodes: nodes,
      allEdges: [edge('_:u', P + 'Pizza', 'operand'), edge('_:u', P + 'Pasta', 'operand'), edge('_:v', P + 'Pizza', 'operand')]
    });
    expect(has(P + 'Pizza', RDFS + 'subClassOf', P + 'Food')).toBe(true);
    expect(has(P + 'Pasta', RDFS + 'subClassOf', P + 'Food')).toBe(true);
    expect(has(P + 'Pizza', RDFS + 'subClassOf', P + 'Meal')).toBe(false);
    expect(quads.some(q => q.predicate.value === OWL + 'unionOf')).toBe(false);
  });

  it('writes a one-of list in full', async () => {
    const nodes = [cls('Spiciness'), ind('Hot'), ind('Mild'), group('_:s', 'oneOf', 'equivalentClass', P + 'Spiciness')];
    const { quads, objectsOf } = await run({
      shownNodes: nodes,
      allEdges: [edge('_:s', P + 'Hot', 'operand'), edge('_:s', P + 'Mild', 'operand')]
    });
    const [enumeration] = objectsOf(P + 'Spiciness', OWL + 'equivalentClass');
    expect(enumeration?.termType).toBe('BlankNode');
    const oneOf = quads.find(q => q.subject.equals(enumeration) && q.predicate.value === OWL + 'oneOf');
    expect(oneOf).toBeDefined();
    const listed = quads.filter(q => q.predicate.value === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first').map(q => q.object.value);
    expect(listed.sort()).toEqual([P + 'Hot', P + 'Mild']);
  });

  it('writes shown disjoint pairs once, only between shown classes, and skips hidden ones', async () => {
    const all = [edge(P + 'A', P + 'B', 'disjointWith'), edge(P + 'B', P + 'A', 'disjointWith'), edge(P + 'A', P + 'Hidden', 'disjointWith')];
    const shown = await run({ shownNodes: [cls('A'), cls('B')], shownEdges: all });
    expect(shown.quads.filter(q => q.predicate.value === OWL + 'disjointWith')).toHaveLength(1);
    const notShown = await run({ shownNodes: [cls('A'), cls('B')], allEdges: all });
    expect(notShown.quads.some(q => q.predicate.value === OWL + 'disjointWith')).toBe(false);
  });

  it('writes shown some and cardinality restrictions as anonymous restriction classes', async () => {
    const { quads, objectsOf } = await run({
      shownNodes: [cls('Pizza'), cls('Topping')],
      shownEdges: [
        edge(P + 'Pizza', P + 'Topping', 'restriction', { propertyIri: P + 'hasTopping', restrictionType: 'some' }),
        edge(P + 'Pizza', XSD + 'integer', 'restriction', { propertyIri: P + 'hasCalories', restrictionType: 'exactly', cardinality: 1 })
      ]
    });
    const restrictions = objectsOf(P + 'Pizza', RDFS + 'subClassOf').filter(o => o.termType === 'BlankNode');
    expect(restrictions).toHaveLength(2);
    const about = (predicate: string) => quads.find(q => restrictions.some(r => r.equals(q.subject)) && q.predicate.value === OWL + predicate);
    expect(about('someValuesFrom')?.object.value).toBe(P + 'Topping');
    expect(about('qualifiedCardinality')?.object.value).toBe('1');
    expect(about('onDataRange')?.object.value).toBe(XSD + 'integer');
    expect(quads.some(q => q.subject.value === P + 'hasTopping' && q.object.value === OWL + 'ObjectProperty')).toBe(true);
    expect(quads.some(q => q.subject.value === P + 'hasCalories' && q.object.value === OWL + 'DatatypeProperty')).toBe(true);
  });

  it('writes properties with domain, range, characteristics and inverse', async () => {
    const nodes = [
      cls('Pizza'), cls('Topping'),
      { id: P + 'hasTopping', label: 'hasTopping', type: 'objectProperty', metadata: { functional: true, inverseOf: P + 'isToppingOf' } } as OntologyNode,
      { id: P + 'isToppingOf', label: 'isToppingOf', type: 'objectProperty', metadata: { inverseOf: P + 'hasTopping' } } as OntologyNode
    ];
    const edges = [relation(P + 'Pizza', P + 'Topping', 'hasTopping'), relation(P + 'Topping', P + 'Pizza', 'isToppingOf')];
    const { has } = await run({ shownNodes: [cls('Pizza'), cls('Topping')], shownEdges: edges, allNodes: nodes, allEdges: edges });
    expect(has(P + 'hasTopping', RDF_TYPE, OWL + 'ObjectProperty')).toBe(true);
    expect(has(P + 'hasTopping', RDF_TYPE, OWL + 'FunctionalProperty')).toBe(true);
    expect(has(P + 'hasTopping', RDFS + 'domain', P + 'Pizza')).toBe(true);
    expect(has(P + 'hasTopping', RDFS + 'range', P + 'Topping')).toBe(true);
    expect(has(P + 'hasTopping', OWL + 'inverseOf', P + 'isToppingOf')).toBe(true);
  });

  it('writes a union domain group as one OR list and keeps two data ranges as separate lines', async () => {
    const nodes = [cls('Pizza'), cls('Pasta'), cls('Chef'), group('_:u', 'union', 'domain', '')];
    const edges = [
      edge('_:u', P + 'Pizza', 'operand'), edge('_:u', P + 'Pasta', 'operand'),
      relation('_:u', P + 'Chef', 'madeBy'),
      relation(P + 'Pizza', XSD + 'string', 'hasCode', 'dataProperty'),
      relation(P + 'Pizza', XSD + 'integer', 'hasCode', 'dataProperty')
    ];
    const { quads, objectsOf } = await run({ shownNodes: nodes, shownEdges: edges, allNodes: nodes, allEdges: edges });
    const membersOf = (s: string, p: string) => {
      const node = objectsOf(s, p)[0];
      const out: string[] = [];
      let list = quads.find(q => q.subject.equals(node) && q.predicate.value === OWL + 'unionOf')?.object;
      while (list && list.value !== RDF_TYPE.replace('type', 'nil')) {
        out.push(quads.find(q => q.subject.equals(list!) && q.predicate.value.endsWith('#first'))!.object.value);
        list = quads.find(q => q.subject.equals(list!) && q.predicate.value.endsWith('#rest'))?.object;
      }
      return out.sort();
    };
    expect(objectsOf(P + 'madeBy', RDFS + 'domain')).toHaveLength(1);
    expect(membersOf(P + 'madeBy', RDFS + 'domain')).toEqual([P + 'Pasta', P + 'Pizza']);
    expect(objectsOf(P + 'hasCode', RDFS + 'range').map(o => o.value).sort()).toEqual([XSD + 'integer', XSD + 'string']);
    expect(quads.some(q => q.predicate.value === OWL + 'unionOf' && quads.some(d => d.subject.equals(q.subject) && d.object.value === RDFS + 'Datatype'))).toBe(false);
  });

  it('declares a property with only a Thing fallback line without a domain or range', async () => {
    const { has, quads } = await run({
      shownNodes: [cls('A')],
      shownEdges: [relation(THING, THING, 'related', 'objectProperty', { vowlOnly: true })]
    });
    expect(has(P + 'related', RDF_TYPE, OWL + 'ObjectProperty')).toBe(true);
    expect(quads.some(q => q.subject.value === P + 'related' && q.predicate.value === RDFS + 'domain')).toBe(false);
  });

  it('keeps the real end of a Thing fallback line', async () => {
    const { has, quads } = await run({
      shownNodes: [cls('Person'), cls('Record')],
      shownEdges: [
        relation(THING, P + 'Person', 'hasPerson', 'objectProperty', { vowlOnly: true }),
        relation(P + 'Person', THING, 'hasRecord', 'objectProperty', { vowlOnly: true }),
        relation(P + 'Record', RDFS + 'Literal', 'hasNote', 'dataProperty', { vowlOnly: true })
      ]
    });
    expect(has(P + 'hasPerson', RDFS + 'range', P + 'Person')).toBe(true);
    expect(has(P + 'hasRecord', RDFS + 'domain', P + 'Person')).toBe(true);
    expect(has(P + 'hasNote', RDF_TYPE, OWL + 'DatatypeProperty')).toBe(true);
    expect(has(P + 'hasNote', RDFS + 'domain', P + 'Record')).toBe(true);
    expect(quads.some(q => q.object.value === THING)).toBe(false);
    expect(quads.some(q => q.subject.value === P + 'hasNote' && q.predicate.value === RDFS + 'range')).toBe(false);
  });

  it('writes a data property only when its line is shown', async () => {
    const data = relation(P + 'Pizza', XSD + 'integer', 'hasCalories', 'dataProperty');
    const shown = await run({ shownNodes: [cls('Pizza')], shownEdges: [data] });
    expect(shown.has(P + 'hasCalories', RDFS + 'domain', P + 'Pizza')).toBe(true);
    expect(shown.has(P + 'hasCalories', RDFS + 'range', XSD + 'integer')).toBe(true);
    const hidden = await run({ shownNodes: [cls('Pizza')], allEdges: [data] });
    expect(hidden.quads.some(q => q.subject.value === P + 'hasCalories')).toBe(false);
  });

  it('writes custom datatypes as ranges and declares them as datatypes', async () => {
    const code: OntologyNode = { id: P + 'RouteCode', label: 'Route code', type: 'datatype' };
    const { has } = await run({
      shownNodes: [cls('Exposure')],
      allNodes: [cls('Exposure'), code],
      shownEdges: [
        relation(P + 'Exposure', P + 'RouteCode', 'hasRoute', 'dataProperty'),
        edge(P + 'Exposure', P + 'RouteCode', 'restriction', { propertyIri: P + 'hasRoute', restrictionType: 'exactly', cardinality: 1 })
      ]
    });
    expect(has(P + 'hasRoute', RDFS + 'range', P + 'RouteCode')).toBe(true);
    expect(has(P + 'RouteCode', RDF_TYPE, RDFS + 'Datatype')).toBe(true);
    expect(has(P + 'RouteCode', RDF_TYPE, OWL + 'Class')).toBe(false);
    expect(has(P + 'RouteCode', RDFS + 'label', 'Route code')).toBe(true);
    expect(has(XSD + 'integer', RDF_TYPE, RDFS + 'Datatype')).toBe(false);
  });

  it('declares the individuals of a one-of list even when they are not shown', async () => {
    const nodes = [cls('Spiciness'), ind('Hot'), group('_:s', 'oneOf', 'equivalentClass', P + 'Spiciness')];
    const { has } = await run({
      shownNodes: [cls('Spiciness'), group('_:s', 'oneOf', 'equivalentClass', P + 'Spiciness')],
      allNodes: nodes,
      allEdges: [edge('_:s', P + 'Hot', 'operand')]
    });
    expect(has(P + 'Hot', RDF_TYPE, OWL + 'NamedIndividual')).toBe(true);
  });

  it('writes individuals with their class', async () => {
    const { has } = await run({
      shownNodes: [cls('Pizza'), ind('Margherita1')],
      shownEdges: [edge(P + 'Margherita1', P + 'Pizza', 'instanceOf')]
    });
    expect(has(P + 'Margherita1', RDF_TYPE, OWL + 'NamedIndividual')).toBe(true);
    expect(has(P + 'Margherita1', RDF_TYPE, P + 'Pizza')).toBe(true);
  });
});
