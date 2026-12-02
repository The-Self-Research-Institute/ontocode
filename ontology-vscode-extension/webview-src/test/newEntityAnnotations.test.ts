import { afterEach, describe, expect, it } from 'vitest';
import type { EntityPreferences } from '../contexts/EntityPreferencesContext';
import {
  configureNewEntityAnnotations,
  stageNewEntityAnnotations,
  withNewEntityAnnotations,
} from '../utils/newEntityAnnotations';

const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const ONTOLOGY = 'http://example.org/onto';
const ORDER = 'http://example.org/onto#Order';

function prefs(overrides: Partial<EntityPreferences> = {}): EntityPreferences {
  return {
    autoGenerateIRI: true,
    iriGenerationPattern: 'namespace_hash_entity',
    customPattern: '{namespace}#{entity}',
    enableAnnotations: true,
    defaultAnnotations: { label: true, comment: true, seeAlso: true, isDefinedBy: true },
    labelLanguage: '',
    addCreator: true,
    addCreatedDate: true,
    confirmBeforeDelete: true,
    expandNewEntities: true,
    selectAfterCreation: true,
    showParentInDialog: true,
    enableDragDrop: true,
    ...overrides,
  };
}

describe('default annotations on new entities', () => {
  afterEach(() => configureNewEntityAnnotations({}));

  it('adds every chosen annotation in the same request as the create', () => {
    configureNewEntityAnnotations({ preferences: prefs({ labelLanguage: 'en' }), ontologyIri: ONTOLOGY, username: 'Soundhar' });
    stageNewEntityAnnotations({ iri: ORDER, comment: 'A customer order', seeAlso: 'https://schema.org/Order' });
    const ops = withNewEntityAnnotations([{ type: 'createClass', iri: ORDER, label: 'Order' }]);
    expect(ops[0]).toEqual({ type: 'createClass', iri: ORDER, label: undefined });
    const added = ops.slice(1);
    expect(added).toContainEqual({ type: 'addAnnotation', iri: ORDER, property: `${RDFS}label`, value: 'Order', language: 'en' });
    expect(added).toContainEqual({ type: 'addAnnotation', iri: ORDER, property: `${RDFS}comment`, value: 'A customer order', language: 'en' });
    expect(added).toContainEqual({ type: 'addAnnotation', iri: ORDER, property: `${RDFS}seeAlso`, target: 'https://schema.org/Order' });
    expect(added).toContainEqual({ type: 'addAnnotation', iri: ORDER, property: `${RDFS}isDefinedBy`, target: ONTOLOGY });
    expect(added).toContainEqual({ type: 'addAnnotation', iri: ORDER, property: 'http://purl.org/dc/terms/creator', value: 'Soundhar' });
    expect(added.find((op) => op.property === 'http://purl.org/dc/terms/created')?.datatype)
      .toBe('http://www.w3.org/2001/XMLSchema#dateTime');
  });

  it('keeps the plain label on the create when no language is set', () => {
    configureNewEntityAnnotations({ preferences: prefs({ addCreator: false, addCreatedDate: false,
      defaultAnnotations: { label: true, comment: false, seeAlso: false, isDefinedBy: false } }) });
    expect(withNewEntityAnnotations([{ type: 'createClass', iri: ORDER, label: 'Order' }]))
      .toEqual([{ type: 'createClass', iri: ORDER, label: 'Order' }]);
  });

  it('adds no label or annotations when defaults are switched off', () => {
    configureNewEntityAnnotations({ preferences: prefs({ enableAnnotations: false }), ontologyIri: ONTOLOGY, username: 'Soundhar' });
    expect(withNewEntityAnnotations([{ type: 'createClass', iri: ORDER, label: 'Order' }]))
      .toEqual([{ type: 'createClass', iri: ORDER, label: undefined }]);
  });

  it('ignores text typed for a different new entity and leaves other edits alone', () => {
    configureNewEntityAnnotations({ preferences: prefs({ addCreator: false, addCreatedDate: false,
      defaultAnnotations: { label: true, comment: true, seeAlso: false, isDefinedBy: false } }) });
    stageNewEntityAnnotations({ iri: `${ONTOLOGY}#Other`, comment: 'Not for Order' });
    expect(withNewEntityAnnotations([{ type: 'createClass', iri: ORDER, label: 'Order' }])).toHaveLength(1);
    const edit = [{ type: 'addSubClassOf', iri: ORDER, target: `${ONTOLOGY}#Thing` }];
    expect(withNewEntityAnnotations(edit)).toBe(edit);
  });
});
