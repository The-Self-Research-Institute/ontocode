import { describe, expect, it } from 'vitest';
import { disjointRule, findDisjointGroup } from '../../src/local/disjointGroups';
import { TextSnapshot } from '../../src/local/documents';
import { findStatement } from '../../src/local/places';

const FARM = 'http://example.org/farm#';
const rule = (...names: string[]) => ({ text: names.join(' and ') + ' cannot overlap', iris: names.map((name) => FARM + name) });
const OWL_PREFIXES = `@prefix : <${FARM}> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n`;
const RDF_HEAD = `<?xml version="1.0"?>\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#">\n`;
const members = (...names: string[]) => names.map((name) => `<owl:Class rdf:about="${FARM}${name}"/>\n`).join('');
const xmlGroup = (...names: string[]) =>
  `<owl:AllDisjointClasses>\n<owl:members rdf:parseType="Collection">\n${members(...names)}</owl:members>\n</owl:AllDisjointClasses>\n`;

const FILES: [string, string, number][] = [
  ['RDF/XML', `${RDF_HEAD}${members('Hen', 'Oak')}${xmlGroup('Cat', 'Dog')}${xmlGroup('Hen', 'Oak', 'Cow')}</rdf:RDF>`, 11],
  ['Turtle', `${OWL_PREFIXES}:Hen a owl:Class .\n[ a owl:AllDisjointClasses ; owl:members ( :Cat :Dog ) ] .\n[] a owl:AllDisjointClasses ;\n  owl:members ( :Hen\n :Oak :Cow ) .\n`, 5],
  ['functional', `Prefix(:=<${FARM}>)\nOntology(<http://example.org/farm>\nDisjointClasses(:Cat :Dog)\nDisjointClasses(:Hen :Oak :Cow)\n)`, 4],
  ['Manchester', `Prefix: : <${FARM}>\nOntology: <http://example.org/farm>\n\nDisjointClasses:\n  Cat, Dog\n\nDisjointClasses:\n  Hen, Oak, Cow\n`, 7],
  ['OWL/XML', `<?xml version="1.0"?>\n<Ontology>\n<DisjointClasses>\n<Class IRI="#Cat"/><Class IRI="#Dog"/>\n</DisjointClasses>\n<DisjointClasses>\n<Class IRI="#Hen"/><Class IRI="#Oak"/><Class IRI="#Cow"/>\n</DisjointClasses>\n</Ontology>`, 6],
];

describe('a rule written for a group of classes', () => {
  it.each(FILES)('is found at its own line in %s', (_format, text, line) => {
    const document = new TextSnapshot('C:/farm/farm.owl', text);
    expect(findDisjointGroup(document, rule('Oak', 'Hen'))?.start.line).toBe(line - 1);
    expect(findDisjointGroup(document, rule('Cow', 'Hen', 'Oak'))?.start.line).toBe(line - 1);
    expect(findDisjointGroup(document, rule('Cat', 'Hen'))).toBeNull();
    expect(findDisjointGroup(document, { ...rule('Oak', 'Hen'), text: 'Oak is a kind of Hen' })).toBeNull();
  });

  it('points a statement in functional syntax at the line that says it', () => {
    const text = `Prefix(:=<${FARM}>)\nOntology(<http://example.org/farm>\nDeclaration(Class(:Hen))\nDeclaration(Class(:Oak))\nSubClassOf(:Hen :Cow)\nSubClassOf(:Hen :Oak)\n)`;
    const document = new TextSnapshot('C:/farm/farm.ofn', text);
    expect(findStatement(document, [FARM + 'Hen', FARM + 'Oak'])?.start.line).toBe(5);
    expect(findStatement(document, [FARM + 'Hen', FARM + 'Dog'])?.start.line).toBe(2);
  });

  it('matches the exact predicate and both full names in either direction', () => {
    const document = new TextSnapshot('C:/farm/farm.ttl', OWL_PREFIXES +
      ':Hen :knows :Oak .\n:Hen owl:disjointWith <http://other.test/#Oak> .\n:Oak owl:disjointWith :Hen .');
    const found = disjointRule(document, rule('Hen', 'Oak').iris);
    expect(found?.range.start.line).toBe(4);
    expect(found?.direct).toBe(true);
    expect(disjointRule(document, rule('Hen', 'Hen').iris)).toBeUndefined();
  });

  it('ignores unrelated lists and links to the explicit XML predicate', () => {
    const xml = RDF_HEAD + xmlGroup('Cat', 'Dog') +
      xmlGroup('Oak', 'Hen').replaceAll('AllDisjointClasses', 'AllDifferent') +
      `<owl:Class rdf:about="${FARM}Hen">\n<owl:disjointWith rdf:resource="${FARM}Cow"/>\n</owl:Class></rdf:RDF>`;
    const document = new TextSnapshot('C:/farm/farm.owl', xml);
    expect(findDisjointGroup(document, rule('Oak', 'Hen'))).toBeNull();
    const found = disjointRule(document, rule('Cow', 'Hen').iris);
    expect(found?.direct).toBe(true);
    expect(found?.range.start.line).toBe(xml.split('\n').findIndex(line => line.includes('owl:disjointWith')));
    expect(disjointRule(document, rule('Cat', 'Dog').iris)?.direct).toBe(false);
  });

  it.each([
    ['nested RDF/XML', `${RDF_HEAD}<owl:Class rdf:about="${FARM}Hen">\n<owl:disjointWith>\n${members('Oak')}</owl:disjointWith>\n</owl:Class>\n${members('Oak')}</rdf:RDF>`, 5],
    ['Manchester', `Prefix: : <${FARM}>\nOntology: <http://example.org/farm>\n\nClass: :Oak\n\nClass: :Hen\n    DisjointWith: \n        :Oak\n`, 8],
    ['JSON-LD', `[\n{\n"@id": "${FARM}Hen",\n"http://www.w3.org/2002/07/owl#disjointWith": [{"@id": "${FARM}Oak"}]\n},\n{"@id": "${FARM}Oak"}\n]`, 4],
  ])('is found when it is written inside one class in %s', (_format, text, line) => {
    expect(findDisjointGroup(new TextSnapshot('C:/farm/farm.owl', text), rule('Hen', 'Oak'))?.start.line).toBe(line - 1);
  });

  it('does not point to another statement about the same two classes', () => {
    const text = `Prefix: : <${FARM}>\nOntology: <http://example.org/farm>\n\nClass: :Oak\n\nClass: :Hen\n    DisjointWith: \n        :Cow\n    SubClassOf: \n        :Oak\n`;
    expect(findDisjointGroup(new TextSnapshot('C:/farm/farm.omn', text), rule('Hen', 'Oak'))).toBeNull();
  });

  it('is not found in a file that cannot be read', () => {
    expect(findDisjointGroup(new TextSnapshot('C:/farm/farm.ttl', `${OWL_PREFIXES}:Hen a`), rule('Oak', 'Hen'))).toBeNull();
  });
});
