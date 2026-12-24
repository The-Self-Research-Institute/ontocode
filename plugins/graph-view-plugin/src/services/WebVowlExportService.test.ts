import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OntologyEdge, OntologyNode } from '../types';
import { buildWebVowlJson, fetchWebVowlHeader, WebVowlDocument } from './WebVowlExportService';

const P = 'http://ex.org/p#';
const THING = 'http://www.w3.org/2002/07/owl#Thing';
const XSD_STRING = 'http://www.w3.org/2001/XMLSchema#string';

const cls = (name: string, extra: Partial<OntologyNode> = {}): OntologyNode => ({ id: P + name, label: name, type: 'class', ...extra });
const group = (id: string, setOperator: string, axiomType?: string, ownerClass?: string): OntologyNode => ({
  id, label: '', type: 'setOperator', metadata: { setOperator, axiomType, ownerClass }
});
const edge = (from: string, to: string, type: OntologyEdge['type'], metadata?: Record<string, unknown>, label = ''): OntologyEdge => ({
  id: `${from}-${type}-${to}-${label}`, from, to, type, label, metadata
});
const objectRelation = (from: string, to: string, prop: string) =>
  edge(from, to, 'propertyRelation', { propertyIri: P + prop, propertyType: 'objectProperty' }, prop);

const classByName = (doc: WebVowlDocument, name: string) => {
  const attr = doc.classAttribute.find(a => a.iri === P + name);
  const type = doc.class.find(c => c.id === attr?.id)?.type;
  return { attr, type };
};
const propertyByName = (doc: WebVowlDocument, name: string) =>
  doc.propertyAttribute.filter(a => a.iri === P + name);
const typesOf = (doc: WebVowlDocument, type: string) => doc.property.filter(p => p.type === type);
const membersOf = (doc: WebVowlDocument, id?: string) => {
  const lines = new Set(typesOf(doc, 'setOperatorProperty').map(p => p.id));
  return doc.propertyAttribute.filter(p => lines.has(p.id) && p.domain === id).map(p => p.range);
};

describe('buildWebVowlJson', () => {
  it('writes every WebVOWL section', () => {
    const doc = buildWebVowlJson([cls('A')], [], { iri: 'http://ex.org/p' });
    expect(Object.keys(doc)).toEqual(expect.arrayContaining([
      'header', 'namespace', 'class', 'classAttribute', 'datatype', 'datatypeAttribute', 'property', 'propertyAttribute'
    ]));
  });

  it('keeps label and comment of a class', () => {
    const doc = buildWebVowlJson([cls('A', { description: 'About A' })], []);
    const { attr } = classByName(doc, 'A');
    expect(attr?.label?.['IRI-based']).toBe('A');
    expect(Object.values(attr?.comment || {})).toEqual(['About A']);
  });

  it('marks classes outside the ontology IRI as external', () => {
    const nodes = [cls('A'), { id: 'http://other.org/B', label: 'B', type: 'class' } as OntologyNode];
    const doc = buildWebVowlJson(nodes, [], { iri: 'http://ex.org/p' });
    expect(classByName(doc, 'A').type).toBe('owl:Class');
    const external = doc.classAttribute.find(a => a.iri === 'http://other.org/B');
    expect(doc.class.find(c => c.id === external?.id)?.type).toBe('externalclass');
    expect(external?.attributes).toContain('external');
  });

  it('writes a disjoint pair only once', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      edge(P + 'A', P + 'B', 'disjointWith'),
      edge(P + 'B', P + 'A', 'disjointWith')
    ]);
    expect(typesOf(doc, 'owl:disjointWith')).toHaveLength(1);
  });

  it('writes subclass lines between named classes and skips Thing', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      edge(P + 'A', P + 'B', 'subClassOf'),
      edge(P + 'B', THING, 'subClassOf')
    ]);
    expect(typesOf(doc, 'rdfs:SubClassOf')).toHaveLength(1);
  });

  it('writes a property with several domains once, with a union domain', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B'), cls('C')], [
      objectRelation(P + 'A', P + 'C', 'p'),
      objectRelation(P + 'B', P + 'C', 'p')
    ]);
    const props = propertyByName(doc, 'p');
    expect(props).toHaveLength(1);
    const domain = doc.classAttribute.find(a => a.id === props[0].domain);
    expect(doc.class.find(c => c.id === domain?.id)?.type).toBe('owl:unionOf');
    expect(membersOf(doc, domain?.id)).toHaveLength(2);
    expect(domain?.union).toBeUndefined();
    expect(domain?.attributes).toEqual(['union', 'anonymous']);
  });

  it('writes some restrictions as someValuesFrom lines with the inverse', () => {
    const restriction = (from: string, to: string) =>
      edge(P + from, P + to, 'restriction', { propertyIri: P + 'hasTopping', propertyLabel: 'hasTopping', restrictionType: 'some' }, to);
    const doc = buildWebVowlJson([cls('Pizza'), cls('Topping'), cls('Hot'), cls('Tomato')], [
      objectRelation(P + 'Pizza', P + 'Topping', 'hasTopping'),
      objectRelation(P + 'Topping', P + 'Pizza', 'isToppingOf'),
      edge(P + 'hasTopping', P + 'isToppingOf', 'inverseOf'),
      restriction('Hot', 'Tomato'),
      restriction('Hot', 'Tomato')
    ]);
    const lines = typesOf(doc, 'owl:someValuesFrom');
    expect(lines).toHaveLength(1);
    const attr = doc.propertyAttribute.find(p => p.id === lines[0].id);
    expect(attr?.iri).toBe(P + 'hasTopping');
    expect(attr?.attributes).toEqual(['someValues', 'object']);
    expect(attr?.domain).toBe(classByName(doc, 'Hot').attr?.id);
    expect(attr?.range).toBe(classByName(doc, 'Tomato').attr?.id);
    expect(attr?.inverse).toBe(propertyByName(doc, 'isToppingOf')[0].id);
    expect(typesOf(doc, 'owl:objectProperty')).toHaveLength(2);
  });

  it('writes a data restriction with a datatype range and an only restriction as allValuesFrom', () => {
    const doc = buildWebVowlJson([cls('Pizza'), cls('Base')], [
      edge(P + 'Pizza', 'http://www.w3.org/2001/XMLSchema#integer', 'restriction', { propertyIri: P + 'hasCalories', restrictionType: 'some' }),
      edge(P + 'Pizza', P + 'Base', 'restriction', { propertyIri: P + 'hasBase', restrictionType: 'only' })
    ]);
    const some = doc.propertyAttribute.find(p => p.id === typesOf(doc, 'owl:someValuesFrom')[0]?.id);
    expect(some?.attributes).toEqual(['someValues', 'datatype']);
    expect(doc.datatypeAttribute.find(d => d.id === some?.range)?.iri).toBe('http://www.w3.org/2001/XMLSchema#integer');
    const only = doc.propertyAttribute.find(p => p.id === typesOf(doc, 'owl:allValuesFrom')[0]?.id);
    expect(only?.attributes).toEqual(['allValues', 'object']);
  });

  it('puts cardinality only on data property lines and draws no extra line for it', () => {
    const dataRelation = edge(P + 'A', XSD_STRING, 'propertyRelation', { propertyIri: P + 'd', propertyType: 'dataProperty' }, 'd');
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      dataRelation,
      objectRelation(P + 'A', P + 'B', 'p'),
      edge(P + 'A', XSD_STRING, 'restriction', { propertyIri: P + 'd', restrictionType: 'min', cardinality: 3 }),
      edge(P + 'A', XSD_STRING, 'restriction', { propertyIri: P + 'd', restrictionType: 'max', cardinality: 5 }),
      edge(P + 'A', P + 'B', 'restriction', { propertyIri: P + 'p', restrictionType: 'exactly', cardinality: 1 })
    ]);
    const [data] = propertyByName(doc, 'd');
    expect(data.minCardinality).toBe('3');
    expect(data.maxCardinality).toBe('5');
    const [object] = propertyByName(doc, 'p');
    expect(object.cardinality).toBeUndefined();
    expect(doc.property).toHaveLength(2);
  });

  it('writes a data property with two ranges as an anonymous node linked to each datatype', () => {
    const doc = buildWebVowlJson([cls('Place')], [
      edge(P + 'Place', P + 'IndoorOutdoorCode', 'propertyRelation', { propertyIri: P + 'status', propertyType: 'dataProperty' }, 'status'),
      edge(P + 'Place', XSD_STRING, 'propertyRelation', { propertyIri: P + 'status', propertyType: 'dataProperty' }, 'status')
    ]);
    const [status] = propertyByName(doc, 'status');
    expect(doc.class.find(c => c.id === status.range)?.type).toBe('owl:Class');
    expect(doc.classAttribute.find(a => a.id === status.range)?.attributes).toEqual(['union', 'anonymous']);
    const links = doc.propertyAttribute.filter(p => p.domain === status.range);
    expect(links).toHaveLength(2);
    links.forEach(link => expect(doc.property.find(p => p.id === link.id)?.type).toBe('setOperatorProperty'));
    const iris = links.map(link => doc.datatypeAttribute.find(d => d.id === link.range)?.iri).sort();
    expect(iris).toEqual([P + 'IndoorOutdoorCode', XSD_STRING].sort());
    expect(doc.datatypeAttribute.some(d => d.iri.endsWith('rdf-schema#Literal'))).toBe(false);
  });

  it('writes a data property with a datatype range', () => {
    const doc = buildWebVowlJson([cls('A')], [
      edge(P + 'A', XSD_STRING, 'propertyRelation', { propertyIri: P + 'name', propertyType: 'dataProperty' }, 'name')
    ]);
    const [prop] = propertyByName(doc, 'name');
    expect(doc.property.find(p => p.id === prop.id)?.type).toBe('owl:datatypeProperty');
    expect(doc.datatypeAttribute.find(d => d.id === prop.range)?.iri).toBe(XSD_STRING);
  });

  it('merges an equivalent group into its class with no extra node', () => {
    const doc = buildWebVowlJson([cls('Pizza'), cls('Cheesy'), group('_:g', 'intersectionOf', 'equivalentClass', P + 'Cheesy')], [
      edge(P + 'Cheesy', '_:g', 'equivalentClass'),
      edge('_:g', P + 'Pizza', 'operand')
    ]);
    const { attr, type } = classByName(doc, 'Cheesy');
    expect(type).toBe('owl:intersectionOf');
    expect(attr?.attributes).toEqual(['intersection']);
    expect(membersOf(doc, attr?.id)).toEqual([classByName(doc, 'Pizza').attr?.id]);
    expect(attr?.intersection).toBeUndefined();
    expect(doc.classAttribute.filter(a => !a.iri)).toHaveLength(0);
  });

  it('merges a subclass group into its class without the equivalent mark', () => {
    const doc = buildWebVowlJson([cls('Person'), cls('Employee'), group('_:g', 'intersectionOf', 'subClassOf', P + 'Employee')], [
      edge(P + 'Employee', '_:g', 'custom', undefined, 'subClassOf'),
      edge('_:g', P + 'Person', 'operand')
    ]);
    const { attr, type } = classByName(doc, 'Employee');
    expect(type).toBe('owl:intersectionOf');
    expect(attr?.attributes).toEqual(['intersection']);
    expect(doc.classAttribute.filter(a => !a.iri)).toHaveLength(0);
    expect(typesOf(doc, 'rdfs:SubClassOf')).toHaveLength(0);
  });

  it('combines several groups of one class', () => {
    const doc = buildWebVowlJson([
      cls('Veg'), cls('Pizza'), cls('Cheese'), cls('Vegetable'),
      group('_:u', 'unionOf', 'equivalentClass', P + 'Veg'),
      group('_:i', 'intersectionOf', 'subClassOf', P + 'Veg')
    ], [
      edge('_:u', P + 'Cheese', 'operand'),
      edge('_:u', P + 'Vegetable', 'operand'),
      edge('_:i', P + 'Pizza', 'operand')
    ]);
    const { attr, type } = classByName(doc, 'Veg');
    expect(type).toBe('owl:intersectionOf');
    expect(membersOf(doc, attr?.id)).toHaveLength(3);
  });

  it('writes a class equal to a list of individuals as a plain class listing all of them', () => {
    const individual = (name: string): OntologyNode => ({ id: P + name, label: name, type: 'individual' });
    const doc = buildWebVowlJson([
      cls('Spiciness'), individual('Hot'), individual('Medium'), individual('Mild'),
      group('_:s', 'oneOf', 'equivalentClass', P + 'Spiciness')
    ], [
      edge(P + 'Spiciness', '_:s', 'equivalentClass'),
      edge('_:s', P + 'Hot', 'operand'),
      edge('_:s', P + 'Medium', 'operand'),
      edge('_:s', P + 'Mild', 'operand'),
      edge(P + 'Mild', P + 'Spiciness', 'instanceOf')
    ]);
    const { attr, type } = classByName(doc, 'Spiciness');
    expect(type).toBe('owl:Class');
    expect(attr?.attributes).toBeUndefined();
    expect(attr?.equivalent).toBeUndefined();
    expect(attr?.individuals?.map(i => i.iri).sort()).toEqual([P + 'Hot', P + 'Medium', P + 'Mild']);
    expect(attr?.instances).toBe(3);
    expect(doc.classAttribute.filter(a => !a.iri)).toHaveLength(0);
  });

  it('draws a separate group node for each use, like WebVOWL', () => {
    const doc = buildWebVowlJson([
      cls('A'), cls('B'), cls('C'), group('_:1', 'unionOf'), group('_:2', 'unionOf')
    ], [
      edge('_:1', P + 'A', 'operand'), edge('_:1', P + 'B', 'operand'),
      edge('_:2', P + 'B', 'operand'), edge('_:2', P + 'A', 'operand'),
      objectRelation('_:1', P + 'C', 'p1'),
      objectRelation('_:2', P + 'C', 'p2')
    ]);
    const first = propertyByName(doc, 'p1')[0].domain;
    const second = propertyByName(doc, 'p2')[0].domain;
    expect(first).not.toBe(second);
    const unions = doc.classAttribute.filter(a => a.id === first || a.id === second);
    expect(unions).toHaveLength(2);
    expect(membersOf(doc, unions[0].id).sort()).toEqual(membersOf(doc, unions[1].id).sort());
    expect(doc.class.filter(c => c.type === 'owl:unionOf')).toHaveLength(2);
  });

  it('borrows a missing domain and range from the inverse property', () => {
    const doc = buildWebVowlJson([cls('Pizza'), cls('Topping')], [
      objectRelation(P + 'Pizza', P + 'Topping', 'hasTopping'),
      objectRelation(THING, THING, 'isToppingOf'),
      edge(P + 'hasTopping', P + 'isToppingOf', 'inverseOf')
    ]);
    const [has] = propertyByName(doc, 'hasTopping');
    const [is] = propertyByName(doc, 'isToppingOf');
    expect(is.domain).toBe(has.range);
    expect(is.range).toBe(has.domain);
    expect(is.inverse).toBe(has.id);
    expect(doc.class.filter(c => c.type === 'owl:Thing')).toHaveLength(0);
  });

  it('shares one group node between a property and the inverse that borrows its end', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B'), cls('Person')], [
      objectRelation(P + 'A', P + 'Person', 'hasPerson'),
      objectRelation(P + 'B', P + 'Person', 'hasPerson'),
      objectRelation(P + 'Person', THING, 'hasRecord'),
      edge(P + 'hasPerson', P + 'hasRecord', 'inverseOf')
    ]);
    const [person] = propertyByName(doc, 'hasPerson');
    const [record] = propertyByName(doc, 'hasRecord');
    expect(record.range).toBe(person.domain);
    expect(doc.class.filter(c => c.type === 'owl:unionOf')).toHaveLength(1);
  });

  it('uses one Thing for an inverse pair with no domain or range', () => {
    const doc = buildWebVowlJson([], [
      objectRelation(THING, THING, 'hasIngredient'),
      objectRelation(THING, THING, 'isIngredientOf'),
      edge(P + 'hasIngredient', P + 'isIngredientOf', 'inverseOf')
    ]);
    const things = doc.class.filter(c => c.type === 'owl:Thing');
    expect(things).toHaveLength(1);
    const [has] = propertyByName(doc, 'hasIngredient');
    expect(has.domain).toBe(things[0].id);
    expect(has.range).toBe(things[0].id);
  });

  it('lists individuals under their class', () => {
    const doc = buildWebVowlJson([cls('Pizza'), { id: P + 'Margherita1', label: 'Margherita1', type: 'individual' }], [
      edge(P + 'Margherita1', P + 'Pizza', 'instanceOf')
    ]);
    const { attr } = classByName(doc, 'Pizza');
    expect(attr?.instances).toBe(1);
    expect(attr?.individuals?.[0].iri).toBe(P + 'Margherita1');
  });

  it('leaves out title and description when the ontology has none', () => {
    const doc = buildWebVowlJson([], [], { iri: 'http://ex.org/p' });
    expect(doc.header.title).toBeUndefined();
    expect(doc.header.description).toBeUndefined();
    expect(doc.header.iri).toBe('http://ex.org/p');
    expect(doc.header.uri).toBeUndefined();
  });

  it('writes header fields with their language', () => {
    const other = { issued: [{ identifier: 'issued', language: 'undefined', value: '2026-08-27', type: 'label' as const }] };
    const doc = buildWebVowlJson([], [], {
      iri: 'http://ex.org/p', title: 'Example', titleLanguage: 'en', description: 'About', descriptionLanguage: 'en',
      version: '1.0.0', authors: ['Team'], labels: { en: 'Ex' }, comments: { de: 'Uber' }, other
    });
    expect(doc.header.title).toEqual({ en: 'Example' });
    expect(doc.header.description).toEqual({ en: 'About' });
    expect(doc.header.languages).toEqual(expect.arrayContaining(['en', 'de']));
    expect(doc.header).toMatchObject({ version: '1.0.0', author: ['Team'], labels: { en: 'Ex' }, comments: { de: 'Uber' }, other });
    expect(doc.header.rdfsLabel).toBeUndefined();
    expect(doc.header.issued).toBeUndefined();
  });

  it('writes baseIri on classes and properties and lists them in the header', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      objectRelation(P + 'A', P + 'B', 'likes'),
      edge(P + 'A', XSD_STRING, 'propertyRelation', { propertyIri: 'http://other.org/q/name', propertyType: 'dataProperty' }, 'name')
    ], { iri: 'http://ex.org/p' });
    expect(classByName(doc, 'A').attr?.baseIri).toBe('http://ex.org/p');
    expect(propertyByName(doc, 'likes')[0].baseIri).toBe('http://ex.org/p');
    expect(doc.propertyAttribute.find(p => p.iri === 'http://other.org/q/name')?.baseIri).toBe('http://other.org/q');
    expect(doc.header.baseIris).toEqual(expect.arrayContaining([
      'http://ex.org/p', 'http://other.org/q', 'http://www.w3.org/2001/XMLSchema'
    ]));
  });

  it('links sub and super properties both ways', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      objectRelation(P + 'A', P + 'B', 'hasParent'),
      objectRelation(P + 'A', P + 'B', 'hasRelative'),
      edge(P + 'hasParent', P + 'hasRelative', 'subPropertyOf')
    ]);
    const child = propertyByName(doc, 'hasParent')[0];
    const parent = propertyByName(doc, 'hasRelative')[0];
    expect(child.superproperty).toEqual([parent.id]);
    expect(parent.subproperty).toEqual([child.id]);
  });

  it('writes the super property on every copy of the child property', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B'), cls('C')], [
      objectRelation(P + 'A', P + 'B', 'hasParent'),
      objectRelation(P + 'A', P + 'B', 'hasRelative'),
      edge(P + 'C', P + 'B', 'restriction', { propertyIri: P + 'hasParent', propertyLabel: 'hasParent', restrictionType: 'some' }),
      edge(P + 'hasParent', P + 'hasRelative', 'subPropertyOf')
    ]);
    const parent = propertyByName(doc, 'hasRelative')[0];
    const copies = doc.propertyAttribute.filter(p => p.iri === P + 'hasParent');
    expect(copies.length).toBe(2);
    copies.forEach(c => expect(c.superproperty).toEqual([parent.id]));
    expect(parent.subproperty).toEqual([copies[0].id]);
  });

  it('skips sub property links to properties that are not exported', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      objectRelation(P + 'A', P + 'B', 'hasParent'),
      edge(P + 'hasParent', P + 'missing', 'subPropertyOf')
    ]);
    expect(propertyByName(doc, 'hasParent')[0].superproperty).toBeUndefined();
  });

  it('writes asymmetric, reflexive and irreflexive characteristics', () => {
    const doc = buildWebVowlJson([cls('A'), cls('B')], [
      edge(P + 'A', P + 'B', 'propertyRelation', { propertyIri: P + 'p1', propertyType: 'objectProperty', asymmetric: true, irreflexive: true }, 'p1'),
      edge(P + 'A', P + 'B', 'propertyRelation', { propertyIri: P + 'p2', propertyType: 'objectProperty', characteristics: ['Reflexive'] }, 'p2'),
      edge(P + 'A', P + 'B', 'propertyRelation', { propertyIri: P + 'p3', propertyType: 'objectProperty', symmetric: true }, 'p3')
    ]);
    expect(propertyByName(doc, 'p1')[0].attributes).toEqual(expect.arrayContaining(['asymmetric', 'irreflexive']));
    expect(propertyByName(doc, 'p1')[0].attributes).not.toContain('reflexive');
    expect(propertyByName(doc, 'p2')[0].attributes).toEqual(['reflexive']);
    expect(propertyByName(doc, 'p3')[0].attributes).toEqual(['symmetric']);
  });
});

describe('fetchWebVowlHeader', () => {
  afterEach(() => vi.unstubAllGlobals());

  const respond = (metadata: unknown, annotations: unknown) => vi.fn(async (url: string) => ({
    ok: true,
    json: async () => ({ success: true, data: url.includes('/annotations') ? annotations : metadata })
  }));

  it('reads IRI, title, version, authors and description from the metadata APIs', async () => {
    const DC = 'http://purl.org/dc/elements/1.1/';
    const fetchMock = respond({ ontologyIRI: 'http://ex.org/p', versionIRI: 'http://ex.org/p/1' }, [
      { propertyIri: DC + 'title', value: 'Example', language: 'en' },
      { propertyIri: DC + 'creator', value: 'Team' },
      { propertyIri: DC + 'description', value: 'About', language: 'en' },
      { propertyIri: 'http://www.w3.org/2002/07/owl#versionInfo', value: '1.0.0' },
      { propertyIri: 'http://www.w3.org/2000/01/rdf-schema#comment', value: 'Not used' }
    ]);
    vi.stubGlobal('fetch', fetchMock);
    const header = await fetchWebVowlHeader('http://api', 'proj', null, true);
    expect(header).toMatchObject({
      iri: 'http://ex.org/p', title: 'Example', titleLanguage: 'en', version: '1.0.0',
      authors: ['Team'], description: 'About', descriptionLanguage: 'en'
    });
    expect(fetchMock.mock.calls.every(([url]) => String(url).endsWith('?draft=true'))).toBe(true);
  });

  it('does not use rdfs:comment as description or the IRI as title', async () => {
    vi.stubGlobal('fetch', respond({ ontologyIRI: 'http://ex.org/p' }, [
      { propertyIri: 'http://www.w3.org/2000/01/rdf-schema#comment', value: 'License text' }
    ]));
    const header = await fetchWebVowlHeader('http://api', 'proj', null, false);
    expect(header.title).toBeUndefined();
    expect(header.description).toBeUndefined();
  });

  it('reads labels, comments and other annotations for the header', async () => {
    const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
    const DCTERMS = 'http://purl.org/dc/terms/';
    vi.stubGlobal('fetch', respond({ ontologyIRI: 'http://ex.org/p' }, [
      { propertyIri: RDFS + 'label', value: 'Example', language: 'en' },
      { propertyIri: RDFS + 'comment', value: 'License text' },
      { propertyIri: DCTERMS + 'license', value: '<https://creativecommons.org/licenses/by/4.0/>' },
      { propertyIri: DCTERMS + 'issued', value: '2026-08-27' },
      { propertyIri: DCTERMS + 'issued', value: '2026-08-27' },
      { propertyIri: DCTERMS + 'title', value: 'Title', language: 'en' }
    ]));
    const header = await fetchWebVowlHeader('http://api', 'proj', null, false);
    expect(header.labels).toEqual({ en: 'Example' });
    expect(header.comments).toEqual({ undefined: 'License text' });
    expect(header.other).toEqual({
      license: [{ identifier: 'license', language: 'undefined', value: 'https://creativecommons.org/licenses/by/4.0/', type: 'iri' }],
      issued: [{ identifier: 'issued', language: 'undefined', value: '2026-08-27', type: 'label' }],
      title: [{ identifier: 'title', language: 'en', value: 'Title', type: 'label' }]
    });
  });

  it('keeps creator, version and title in the other list as well', async () => {
    const DC = 'http://purl.org/dc/elements/1.1/';
    vi.stubGlobal('fetch', respond({ ontologyIRI: 'http://ex.org/p' }, [
      { propertyIri: DC + 'creator', value: 'Team', language: 'en' },
      { propertyIri: 'http://www.w3.org/2002/07/owl#versionInfo', value: '1.0.0' },
      { propertyIri: DC + 'description', value: 'About' }
    ]));
    const header = await fetchWebVowlHeader('http://api', 'proj', null, false);
    expect(header.authors).toEqual(['Team']);
    expect(header.version).toBe('1.0.0');
    expect(Object.keys(header.other || {}).sort()).toEqual(['creator', 'versionInfo']);
  });

  it('reads the prefixes and writes them as prefixList', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({
        success: true,
        data: url.includes('/prefixes')
          ? [{ prefix: 'peo', namespace: 'https://w3id.org/peo/' }, { prefix: 'owl', namespace: 'http://www.w3.org/2002/07/owl#' }, { prefix: 'bad' }]
          : url.includes('/annotations') ? [] : { ontologyIRI: 'http://ex.org/p' }
      })
    })));
    const header = await fetchWebVowlHeader('http://api', 'proj', null, false);
    expect(header.prefixes).toEqual({ peo: 'https://w3id.org/peo/', owl: 'http://www.w3.org/2002/07/owl#' });
    const doc = buildWebVowlJson([], [], header);
    expect(doc.header.prefixList).toEqual(header.prefixes);
  });

  it('returns an empty header when the APIs fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const header = await fetchWebVowlHeader('http://api', 'proj', null, false);
    expect(header.iri).toBeUndefined();
    expect(header.title).toBeUndefined();
  });
});
