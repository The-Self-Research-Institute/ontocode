import { describe, expect, it } from 'vitest';
import { iriOfCode, relationOf, sayReasons, takeOtherNames, takeSuccessors, unquoted, type AnnotationEntry } from './classFacts';

const OBO = 'http://purl.obolibrary.org/obo/';
const OIO = 'http://www.geneontology.org/formats/oboInOwl#';
const entry = (key: string, ...values: string[]): AnnotationEntry => ({ key, name: key, values });
const nothingLoaded = () => undefined;

describe('the readable facts of a class', () => {
  it('reads a relation to another class', () => {
    const axiom = { id: '_:b0', definition: "'part of' some 'intracellular organelle lumen'", isRestriction: 'true', fillerIri: `${OBO}GO_0070013` };
    expect(relationOf(axiom, nothingLoaded)).toEqual({ how: 'part of', target: { iri: `${OBO}GO_0070013`, label: 'intracellular organelle lumen' } });
    expect(relationOf(axiom, () => 'lumen')!.target.label).toBe('lumen');
    expect(relationOf({ ...axiom, definition: "regulates some 'apoptotic process'" }, nothingLoaded)!.how).toBe('regulates');
    expect(relationOf({ ...axiom, definition: "'has part' min 2 leg" }, nothingLoaded)).toMatchObject({ how: 'has part min 2', target: { label: 'leg' } });
    expect(relationOf({ ...axiom, definition: "'has some part' only 'a some b'" }, nothingLoaded)).toMatchObject({ how: 'has some part only', target: { label: 'a some b' } });
  });

  it('leaves everything else to the plain text', () => {
    expect(relationOf({ definition: "'part of' some (a and b)", isRestriction: 'true' }, nothingLoaded)).toBeNull();
    expect(relationOf({ id: `${OBO}GO_1`, definition: 'nucleus' }, nothingLoaded)).toBeNull();
    expect(relationOf({ definition: 'hasSelf', isRestriction: 'true', fillerIri: `${OBO}GO_1` }, nothingLoaded)).toBeNull();
  });

  it('takes the quotation marks off a name', () => {
    expect(unquoted("'programmed cell death'")).toBe('programmed cell death');
    expect(unquoted("'3\\'-5\\' exonuclease'")).toBe("3'-5' exonuclease");
    expect(unquoted('nucleus')).toBe('nucleus');
  });

  it('collects the other names, exact ones first, each once', () => {
    const list = [entry(`${OIO}hasRelatedSynonym`, 'suicide', 'apoptosis'), entry(`${OBO}IAO_0000115`, 'A process'), entry(`${OIO}hasExactSynonym`, 'apoptosis')];
    expect(takeOtherNames(list)).toEqual([{ name: 'apoptosis', kind: undefined }, { name: 'suicide', kind: 'related' }]);
    expect(list.map(({ key }) => key)).toEqual([`${OBO}IAO_0000115`]);
  });

  it('finds what replaces a retired class, written as an address or as a code', () => {
    const list = [entry(`${OBO}IAO_0100001`, `${OBO}GO_0006915`), entry(`${OIO}consider`, 'GO:0008150', 'free text')];
    expect(takeSuccessors(list, `${OBO}GO_0006917`)).toEqual({ replacedBy: [`${OBO}GO_0006915`], consider: [`${OBO}GO_0008150`] });
    expect(list).toEqual([]);
    expect(iriOfCode('GO:0008150', '')).toBeNull();
  });

  it('says in words why a class was retired', () => {
    const list = [entry(`${OBO}IAO_0000231`, `${OBO}IAO_0000227`, 'too vague')];
    sayReasons(list);
    expect(list[0].values).toEqual(['terms merged', 'too vague']);
  });
});
