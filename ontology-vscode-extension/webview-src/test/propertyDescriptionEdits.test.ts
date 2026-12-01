import { describe, expect, it } from 'vitest';
import { invertedPropertyEdit, namedDatatypeIri } from '../utils/propertyDescriptionEdits';

describe('data-property range identity', () => {
  it('expands the saved display prefix and preserves a custom datatype IRI', () => {
    expect(namedDatatypeIri('xsd:string')).toBe('http://www.w3.org/2001/XMLSchema#string');
    expect(namedDatatypeIri('urn:clinical:score')).toBe('urn:clinical:score');
  });

  it.each(['xsd:integer[>= 0]', 'http://www.w3.org/2001/XMLSchema#integer[>=0]'])(
    'keeps the expression %s out of named-range replacement', expression => {
      expect(namedDatatypeIri(expression)).toBeUndefined();
    },
  );
});

describe('inverted property selection', () => {
  it('replaces just the selected inverse with an equivalence in one batch', () => {
    expect(invertedPropertyEdit('urn:p', 'inverse', 'urn:new', 'urn:old')).toEqual([
      { type: 'deleteInverseProperty', iri: 'urn:p', target: 'urn:old' },
      { type: 'addEquivalentProperty', iri: 'urn:p', target: 'urn:new' },
    ]);
  });

  it('adds an inverse when equivalence to an inverse is selected', () => {
    expect(invertedPropertyEdit('urn:p', 'equivalent', 'urn:q', null)).toEqual([
      { type: 'addInverseProperty', iri: 'urn:p', target: 'urn:q' },
    ]);
  });
});
