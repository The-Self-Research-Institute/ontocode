export interface Ref { iri: string; label: string }
export interface Relation { how: string; target: Ref }
export interface OtherName { name: string; kind?: string }
export interface AnnotationEntry { key: string; name: string; values: string[] }

const RESTRICTION = /^('(?:[^'\\]|\\.)*'|\S+) (some|only|value|(?:min|max|exactly) \d+) ([\s\S]+)$/;
const CODE = /^([A-Za-z][\w.-]*):(\w+)$/;

export const ANNOTATION_NAMES: Record<string, string> = {
  IAO_0000115: 'Definition',
  IAO_0000116: 'Editor note',
  IAO_0000117: 'Term editor',
  IAO_0000118: 'Alternative term',
  IAO_0000119: 'Definition source',
  IAO_0000112: 'Example of usage',
  IAO_0000114: 'Curation status',
  IAO_0000231: 'Why it is retired',
  IAO_0000233: 'Discussion of this term',
  id: 'Code',
  hasAlternativeId: 'Older codes',
  hasDbXref: 'In other databases',
  hasOBONamespace: 'Part of the ontology',
  inSubset: 'Used in these subsets',
  created_by: 'Created by',
  creation_date: 'Created on',
  comment: 'Comment',
  isDefinedBy: 'Defined by',
  seeAlso: 'See also',
  deprecated: 'Deprecated'
};

const NAME_KINDS: Record<string, string | undefined> = {
  hasExactSynonym: undefined,
  IAO_0000118: undefined,
  altLabel: undefined,
  hasNarrowSynonym: 'narrower',
  hasBroadSynonym: 'broader',
  hasRelatedSynonym: 'related'
};

const REASONS: Record<string, string> = {
  IAO_0000103: 'failed exploratory term',
  IAO_0000226: 'placeholder removed',
  IAO_0000227: 'terms merged',
  IAO_0000228: 'term imported',
  IAO_0000229: 'term split',
  OMO_0001000: 'out of scope'
};

export function localName(iri: string): string {
  if (!iri) return '';
  const cut = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  return cut >= 0 ? iri.slice(cut + 1) : iri;
}

export const isIri = (value?: string | null): value is string => !!value && /^(https?|urn):/i.test(value);

export const unquoted = (text: string): string => text.trim().replace(/^'([\s\S]*)'$/, '$1').replace(/\\'/g, "'");

export const isRestriction = (axiom: any): boolean => axiom?.isRestriction === true || axiom?.isRestriction === 'true';

export function relationOf(axiom: any, loadedLabel: (iri: string) => string | undefined): Relation | null {
  const parts = RESTRICTION.exec(String(axiom?.definition ?? ''));
  if (!isRestriction(axiom) || !isIri(axiom.fillerIri) || !parts) return null;
  const [, property, kind, filler] = parts;
  return {
    how: `${unquoted(property)}${kind === 'some' ? '' : ` ${kind}`}`,
    target: { iri: axiom.fillerIri, label: loadedLabel(axiom.fillerIri) ?? unquoted(filler) }
  };
}

function taken(annotations: AnnotationEntry[], isWanted: (short: string) => boolean): AnnotationEntry[] {
  const found = annotations.filter(({ key }) => isWanted(localName(key)));
  for (const entry of found) annotations.splice(annotations.indexOf(entry), 1);
  return found;
}

export function takeOtherNames(annotations: AnnotationEntry[]): OtherName[] {
  const entries = taken(annotations, short => short in NAME_KINDS);
  const rank = ({ key }: AnnotationEntry) => Object.keys(NAME_KINDS).indexOf(localName(key));
  const seen = new Set<string>();
  return entries.sort((a, b) => rank(a) - rank(b)).flatMap(({ key, values }) => values.flatMap(name => {
    if (seen.has(name)) return [];
    seen.add(name);
    return [{ name, kind: NAME_KINDS[localName(key)] }];
  }));
}

export const iriOfCode = (value: string, like: string): string | null => {
  const code = CODE.exec(value.trim());
  if (isIri(value)) return value.trim();
  return code && isIri(like) ? `${like.slice(0, like.length - localName(like).length)}${code[1]}_${code[2]}` : null;
};

export function takeSuccessors(annotations: AnnotationEntry[], like: string): { replacedBy: string[]; consider: string[] } {
  const irisOf = (entries: AnnotationEntry[]) =>
    [...new Set(entries.flatMap(({ values }) => values.flatMap(value => iriOfCode(value, like) ?? [])))];
  return {
    replacedBy: irisOf(taken(annotations, short => short === 'IAO_0100001' || short === 'replacedBy' || short === 'isReplacedBy')),
    consider: irisOf(taken(annotations, short => short === 'consider'))
  };
}

export function sayReasons(annotations: AnnotationEntry[]): void {
  for (const entry of annotations) {
    if (localName(entry.key) === 'IAO_0000231') entry.values = entry.values.map(value => REASONS[localName(value)] ?? value);
  }
}
