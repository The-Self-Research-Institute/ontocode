import { describe, expect, it } from 'vitest';
import { ONTOLOGY_FILE, TextSnapshot, isEditable } from '../../src/local/documents';
import { findEntity } from '../../src/local/places';

const COW = 'http://example.org/farm#Cow';
const FORMATS: Array<[string, number, boolean, string]> = [
  ['farm.ttl', 1, true, '@prefix : <http://example.org/farm#> .\n:Cow a :Class .\n'],
  ['farm.shacl', 1, true, '@prefix : <http://example.org/farm#> .\n:Cow a :Class .\n'],
  ['farm.nt', 1, false, '<http://example.org/farm#Pig> <http://e/p> <http://example.org/farm#Cow> .\n<http://example.org/farm#Cow> <http://e/p> <http://e/o> .\n'],
  ['farm.ofn', 3, false, 'Prefix(:=<http://example.org/farm#>)\nOntology(<http://example.org/farm>\nDeclaration(Class(:Pig))\nDeclaration(Class(:Cow))\nSubClassOf(:Cow :Pig)\n)\n'],
  ['farm.omn', 4, false, 'Prefix: : <http://example.org/farm#>\nOntology: <http://example.org/farm>\nClass: :Pig\n    SubClassOf: :Cow\nClass: :Cow\n'],
  ['farm.owx', 3, false, '<?xml version="1.0"?>\n<Ontology xmlns="http://www.w3.org/2002/07/owl#">\n<SubClassOf><Class IRI="#Cow"/></SubClassOf>\n<Declaration><Class IRI="#Cow"/></Declaration>\n</Ontology>\n'],
  ['farm.jsonld', 2, false, '[ {\n  "@type" : [ "http://www.w3.org/2002/07/owl#Class" ],\n  "@id" : "http://example.org/farm#Cow"\n} ]\n'],
  ['farm.rj', 1, false, '{\n  "http://example.org/farm#Cow" : {\n  }\n}\n'],
  ['farm.trix', 2, false, '<?xml version="1.0"?>\n<TriX xmlns="http://www.w3.org/2004/03/trix/trix-1/"><graph><triple>\n<uri>http://example.org/farm#Cow</uri></triple></graph></TriX>\n'],
];

describe('every kind of ontology file', () => {
  it.each(FORMATS)('%s: finds the name on its line and knows whether it may change the text', (name, line, editable, text) => {
    const document = new TextSnapshot('C:/farm/' + name, text);
    expect(ONTOLOGY_FILE.test(name)).toBe(true);
    expect(findEntity(document, COW)?.start.line).toBe(line);
    expect(isEditable(document, text)).toBe(editable);
  });

  it('finds an OBO term by its number', () => {
    const document = new TextSnapshot('C:/farm/farm.obo', 'format-version: 1.2\n\n[Term]\nid: FARM:0001\nname: cow\n');
    expect(findEntity(document, 'http://purl.obolibrary.org/obo/FARM_0001')?.start.line).toBe(3);
  });
});
