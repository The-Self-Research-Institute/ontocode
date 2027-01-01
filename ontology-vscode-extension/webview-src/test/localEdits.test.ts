import { Parser } from 'n3';
import { describe, expect, it } from 'vitest';
import { applyChanges, type ChangePlan } from '../../src/local/text/change';
import {
  addStatement,
  changeText,
  commonLabelLanguage,
  labelsOf,
  removeStatement,
  fitsEverywhere,
  renameEntity,
  splitPredicate,
} from '../../src/local/text/edits';
import { OWL, RDF, RDFS } from '../../src/local/text/format';

const FARM = 'http://example.org/farm#';
const COW = FARM + 'Cow';
const ANIMAL = FARM + 'Animal';
const LABEL = RDFS + 'label';
const PARENT = RDFS + 'subClassOf';
const LOOK_AT = RDFS + 'seeAlso';

const TURTLE = `@prefix : <${FARM}> .
@prefix owl: <${OWL}> .
@prefix rdfs: <${RDFS}> .

# :Cow is the main class
:Cow a owl:Class ;
    rdfs:label "cow"@en ;
    rdfs:comment "A :Cow eats grass # not meat"@en ;
    rdfs:subClassOf :Animal , :Vegetarian .

:Animal a owl:Class .
:Vegetarian a owl:Class ; rdfs:label "vegetarian"@en .
:CowShed a owl:Class ;
    rdfs:seeAlso :Cow .
:Barn rdfs:seeAlso :CowShed .
`;

const XML = `<?xml version="1.0"?>
<!DOCTYPE rdf:RDF [ <!ENTITY farm "${FARM}" > ]>
<rdf:RDF xmlns="${FARM}"
     xml:base="http://example.org/farm"
     xmlns:owl="${OWL}"
     xmlns:rdf="${RDF}"
     xmlns:rdfs="${RDFS}">

    <!-- #Cow is the main class -->
    <owl:Class rdf:about="#Cow">
        <rdfs:label xml:lang="en">cow</rdfs:label>
        <rdfs:subClassOf rdf:resource="&farm;Animal"/>
    </owl:Class>
    <owl:Class rdf:about="#Animal"/>
    <owl:Class rdf:about="#CowShed">
        <rdfs:seeAlso rdf:resource="#Cow"/>
    </owl:Class>
    <Cow rdf:about="#Daisy">
        <rdfs:label>Daisy &amp; friends</rdfs:label>
    </Cow>
</rdf:RDF>
`;

function changed(text: string, plan: ChangePlan): string {
  expect(plan.refusal).toBeUndefined();
  return applyChanges(text, plan.changes);
}

function facts(turtle: string): string[] {
  return new Parser().parse(turtle).map((fact) => [fact.subject.id, fact.predicate.id, fact.object.id].join(' '));
}

function difference(before: string, after: string): { added: string[]; removed: string[] } {
  const [old, now] = [facts(before), facts(after)];
  return { added: now.filter((fact) => !old.includes(fact)), removed: old.filter((fact) => !now.includes(fact)) };
}

describe('changing a Turtle file', () => {
  it('adds a label to a class that has only one line', () => {
    const result = changed(TURTLE, addStatement(TURTLE, ANIMAL, LABEL, { text: 'animal', language: 'en' }));
    expect(result).toBe(TURTLE.replace(':Animal a owl:Class .', ':Animal a owl:Class ;\n    rdfs:label "animal"@en .'));
    expect(difference(TURTLE, result)).toEqual({ added: [`${ANIMAL} ${LABEL} "animal"@en`], removed: [] });
  });

  it('adds a line of its own to a class that has several lines', () => {
    const result = changed(TURTLE, addStatement(TURTLE, COW, PARENT, { iri: FARM + 'Mammal' }));
    expect(result).toBe(TURTLE.replace(':Cow a owl:Class ;', ':Cow a owl:Class ;\n    rdfs:subClassOf :Mammal ;'));
  });

  it('removes one of two parents and keeps the other', () => {
    const result = changed(TURTLE, removeStatement(TURTLE, COW, PARENT, { iri: ANIMAL }));
    expect(result).toBe(TURTLE.replace(':Animal , :Vegetarian .', ':Vegetarian .'));
    expect(difference(TURTLE, result)).toEqual({ added: [], removed: [`${COW} ${PARENT} ${ANIMAL}`] });
  });

  it('removes the whole line when nothing else is on it', () => {
    const result = changed(TURTLE, removeStatement(TURTLE, COW, LABEL, { text: 'cow', language: 'en' }));
    expect(result).toBe(TURTLE.replace('    rdfs:label "cow"@en ;\n', ''));
  });

  it('moves the closing dot when the last statement goes', () => {
    const result = changed(TURTLE, removeStatement(TURTLE, FARM + 'CowShed', LOOK_AT, { iri: COW }));
    expect(difference(TURTLE, result)).toEqual({ added: [], removed: [`${FARM}CowShed ${LOOK_AT} ${COW}`] });
  });

  it('removes the name too when its only statement goes', () => {
    const result = changed(TURTLE, removeStatement(TURTLE, FARM + 'Barn', LOOK_AT, { iri: FARM + 'CowShed' }));
    expect(result).toBe(TURTLE.replace(':Barn rdfs:seeAlso :CowShed .\n', ''));
  });

  it('changes the wording of a label and keeps its language', () => {
    const plan = changeText(TURTLE, COW, LABEL, { text: 'cow', language: 'en' }, 'dairy "cow"\\bull');
    expect(difference(TURTLE, changed(TURTLE, plan))).toEqual({
      added: [`${COW} ${LABEL} "dairy "cow"\\bull"@en`],
      removed: [`${COW} ${LABEL} "cow"@en`],
    });
  });

  it('renames every use, but not longer names, comments or text in quotation marks', () => {
    const result = changed(TURTLE, renameEntity(TURTLE, COW, FARM + 'Cattle'));
    expect(result).toBe(TURTLE.replace(':Cow a owl', ':Cattle a owl').replace('seeAlso :Cow .', 'seeAlso :Cattle .'));
  });

  it('keeps Windows line breaks', () => {
    const windows = TURTLE.replace(/\n/g, '\r\n');
    const result = changed(windows, addStatement(windows, ANIMAL, LABEL, { text: 'animal', language: 'en' }));
    expect(result.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('does not delete a comment that stands between two parents', () => {
    const text = TURTLE.replace(':Animal , :Vegetarian', ':Animal , # see the vet\n        :Vegetarian');
    expect(removeStatement(text, COW, PARENT, { iri: ANIMAL }).refusal).toBe('a comment stands in the way');
  });
});

describe('a better word must fit its place', () => {
  const OWL_WORDS = 'http://www.w3.org/2002/07/owl#';
  const at = (text: string, word: string) => [text.indexOf(word)];

  it.each([
    [':A a owl:class .', 'owl:class', 'Class', true],
    [':A a :B , owl:class .', 'owl:class', 'Class', true],
    [':p owl:functionalProperty true .', 'owl:functionalProperty', 'FunctionalProperty', false],
    [':A owl:disjointwith :B .', 'owl:disjointwith', 'disjointWith', true],
  ])('%s', (text, word, better, fits) => {
    expect(fitsEverywhere(text, at(text, word), OWL_WORDS + better)).toBe(fits);
  });
});

describe('splitting one word into two', () => {
  const SH = 'http://www.w3.org/ns/shacl#';
  const both = [SH + 'minLength', SH + 'maxLength'];
  const head = `@prefix sh: <${SH}> .\n@prefix : <${FARM}> .\n`;

  it('keeps the value, also inside brackets and in full addresses', () => {
    const text = head + `:A sh:property [ sh:path :code ; sh:length   16 ] ; <${SH}length> "8" .\n`;
    expect(changed(text, splitPredicate(text, SH + 'length', both))).toBe(
      head + `:A sh:property [ sh:path :code ; sh:minLength   16 ; sh:maxLength   16 ] ; <${SH}minLength> "8" ; <${SH}maxLength> "8" .\n`,
    );
  });

  it('changes nothing when a value is more than a number or a text', () => {
    const text = head + ':A sh:length [ :b 1 ] .\n';
    expect(splitPredicate(text, SH + 'length', both).changes).toBeUndefined();
  });
});

describe('changing an RDF/XML file', () => {
  it('opens a closed element to add a label', () => {
    const result = changed(XML, addStatement(XML, ANIMAL, LABEL, { text: 'fish & <birds>', language: 'en' }));
    expect(result).toBe(
      XML.replace(
        '<owl:Class rdf:about="#Animal"/>',
        '<owl:Class rdf:about="#Animal">\n'
          + '        <rdfs:label xml:lang="en">fish &amp; &lt;birds&gt;</rdfs:label>\n    </owl:Class>',
      ),
    );
  });

  it('adds a line of its own to an open element', () => {
    const result = changed(XML, addStatement(XML, COW, PARENT, { iri: FARM + 'Mammal' }));
    expect(result).toBe(
      XML.replace(
        '<owl:Class rdf:about="#Cow">',
        `<owl:Class rdf:about="#Cow">\n        <rdfs:subClassOf rdf:resource="${FARM}Mammal"/>`,
      ),
    );
  });

  it('removes a statement that is written with a short form', () => {
    const result = changed(XML, removeStatement(XML, COW, PARENT, { iri: ANIMAL }));
    expect(result).toBe(XML.replace('        <rdfs:subClassOf rdf:resource="&farm;Animal"/>\n', ''));
  });

  it('finds a label by what it says, not by how it is written', () => {
    const daisy = { text: 'Daisy & friends', language: '' };
    const result = changed(XML, changeText(XML, FARM + 'Daisy', LABEL, daisy, 'Daisy < Bella'));
    expect(result).toBe(XML.replace('Daisy &amp; friends', 'Daisy &lt; Bella'));
  });

  it('renames in addresses, short forms and element names', () => {
    const cattle = changed(XML, renameEntity(XML, COW, FARM + 'Cattle'));
    expect(cattle).toBe(
      XML.replace('rdf:about="#Cow"', 'rdf:about="#Cattle"')
        .replace('rdf:resource="#Cow"', 'rdf:resource="#Cattle"')
        .replace('<Cow rdf', '<Cattle rdf')
        .replace('</Cow>', '</Cattle>'),
    );
    const creature = changed(XML, renameEntity(XML, ANIMAL, FARM + 'Creature'));
    expect(creature).toBe(XML.replace('&farm;Animal', '&farm;Creature').replace('"#Animal"', '"#Creature"'));
  });
});

describe('refusing an unsafe change', () => {
  it.each([
    ['a name that is already used', COW, ANIMAL, 'the new name is already used in this file'],
    ['another web address', COW, 'http://example.org/other#Cow', 'only the last part of the address can be changed'],
    ['a name with a space', COW, FARM + 'Big cow', 'the new name has characters that are not safe in every file format'],
    ['a name that is not in the file', FARM + 'Pig', FARM + 'Hog', 'not used in this file'],
  ])('does not rename to or from %s', (_, from, to, refusal) => {
    expect(renameEntity(TURTLE, from, to).refusal).toBe(refusal);
    expect(renameEntity(XML, from, to).refusal).toBe(refusal);
  });

  it.each([
    ['Manchester syntax', `Prefix: : <${FARM}>\nOntology: <http://example.org/farm>\nClass: Cow\n`],
    ['functional syntax', `Prefix(:=<${FARM}>)\nOntology(<http://example.org/farm>\nDeclaration(Class(:Cow))\n)`],
  ])('does not change %s', (_, text) => {
    const plan = addStatement(text, COW, LABEL, { text: 'cow', language: 'en' });
    expect(plan.refusal).toBe('this file format is not supported yet');
  });

  it('does not guess when the statement or the class is not there', () => {
    for (const text of [TURTLE, XML]) {
      expect(removeStatement(text, COW, PARENT, { iri: FARM + 'Plant' }).refusal).toContain('does not change');
      expect(addStatement(text, FARM + 'Pig', LABEL, { text: 'pig', language: 'en' }).refusal).toContain('no block');
    }
  });

  it('refuses a broken file instead of failing', () => {
    const broken = TURTLE.replace('"cow"@en', '"cow');
    expect(renameEntity(broken, COW, FARM + 'Cattle').refusal).toBeTruthy();
  });
});

describe('reading labels', () => {
  it('reads the labels of one class in both formats', () => {
    expect(labelsOf(TURTLE, COW)).toEqual([{ text: 'cow', language: 'en' }]);
    expect(labelsOf(XML, COW)).toEqual([{ text: 'cow', language: 'en' }]);
    expect(labelsOf(XML, FARM + 'Daisy')).toEqual([{ text: 'Daisy & friends', language: '' }]);
  });

  it('suggests the language most labels already have', () => {
    expect(commonLabelLanguage(':a rdfs:label "Kuh"@de . :b rdfs:label "Hund"@de . :c rdfs:label "cat"@en .')).toBe('de');
    expect(commonLabelLanguage(':a rdfs:label "cow" .')).toBe('');
    expect(commonLabelLanguage(':a a owl:Class .')).toBe('en');
  });
});
