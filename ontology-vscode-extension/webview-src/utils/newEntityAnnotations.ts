import type { EntityPreferences } from '../contexts/EntityPreferencesContext';
import type { MutationOp } from '../services/ontologyMutationService';

const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const DCTERMS = 'http://purl.org/dc/terms/';
const XSD_DATE_TIME = 'http://www.w3.org/2001/XMLSchema#dateTime';
const CREATE_TYPES = new Set([
  'createClass', 'createObjectProperty', 'createDataProperty',
  'createAnnotationProperty', 'createIndividual', 'createDatatype',
]);

export interface NewEntityContext {
  preferences?: EntityPreferences;
  ontologyIri?: string;
  username?: string;
}

export interface StagedAnnotations {
  iri?: string;
  comment?: string;
  seeAlso?: string;
}

let context: NewEntityContext = {};
let staged: StagedAnnotations = {};

export function configureNewEntityAnnotations(next: NewEntityContext): void {
  context = next;
}

export function stageNewEntityAnnotations(values: StagedAnnotations): void {
  staged = values;
}

export function clearStagedAnnotations(): void {
  staged = {};
}

function isIri(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:[^\s<>"]+$/i.test(value);
}

function annotationsFor(op: MutationOp, now: string): MutationOp[] {
  const prefs = context.preferences;
  if (!prefs?.enableAnnotations) return [];
  const chosen = prefs.defaultAnnotations;
  const language = (prefs.labelLanguage || '').trim();
  const added: MutationOp[] = [];
  const add = (property: string, fields: Partial<MutationOp>) =>
    added.push({ type: 'addAnnotation', iri: op.iri, property, ...fields });
  if (chosen.label && op.label && language) add(`${RDFS}label`, { value: op.label, language });
  const typed = staged.iri === op.iri ? staged : {};
  const comment = typed.comment?.trim();
  if (chosen.comment && comment) add(`${RDFS}comment`, language ? { value: comment, language } : { value: comment });
  const seeAlso = typed.seeAlso?.trim();
  if (chosen.seeAlso && seeAlso) add(`${RDFS}seeAlso`, isIri(seeAlso) ? { target: seeAlso } : { value: seeAlso });
  if (chosen.isDefinedBy && context.ontologyIri && isIri(context.ontologyIri)) {
    add(`${RDFS}isDefinedBy`, { target: context.ontologyIri });
  }
  if (prefs.addCreator && context.username) add(`${DCTERMS}creator`, { value: context.username });
  if (prefs.addCreatedDate) add(`${DCTERMS}created`, { value: now, datatype: XSD_DATE_TIME });
  return added;
}

export function withNewEntityAnnotations(ops: MutationOp[]): MutationOp[] {
  if (!ops.some((op) => CREATE_TYPES.has(op.type))) return ops;
  const prefs = context.preferences;
  const now = new Date().toISOString();
  const out: MutationOp[] = [];
  for (const op of ops) {
    if (!CREATE_TYPES.has(op.type) || !op.iri) {
      out.push(op);
      continue;
    }
    const keepLabel = !prefs
      || (prefs.enableAnnotations && prefs.defaultAnnotations.label && !(prefs.labelLanguage || '').trim());
    out.push(keepLabel || !op.label ? op : { ...op, label: undefined });
    out.push(...annotationsFor(op, now));
  }
  clearStagedAnnotations();
  return out;
}
