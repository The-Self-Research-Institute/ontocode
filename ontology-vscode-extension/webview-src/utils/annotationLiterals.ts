export interface AnnotationLiteral {
  property: string;
  value: string;
  language: string;
  datatype?: string | null;
}

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const PLAIN_DATATYPES = new Set([
  '',
  `${XSD}string`,
  'xsd:string',
  'http://www.w3.org/1999/02/22-rdf-syntax-ns#PlainLiteral',
]);

export const annotationLiteralsOf = (item: unknown): AnnotationLiteral[] | undefined => {
  const list = (item as { annotationLiterals?: unknown } | null | undefined)?.annotationLiterals;
  return Array.isArray(list) ? (list as AnnotationLiteral[]) : undefined;
};

export const matchingLiterals = (
  literals: AnnotationLiteral[] | null | undefined,
  property: string,
  value: string,
): AnnotationLiteral[] =>
  Array.isArray(literals) ? literals.filter((l) => l && l.property === property && l.value === value) : [];

export const literalDatatype = (literal: Pick<AnnotationLiteral, 'language' | 'datatype'>): string | undefined => {
  const datatype = literal.datatype || '';
  return literal.language || PLAIN_DATATYPES.has(datatype) ? undefined : datatype;
};

export const literalTag = (literal: AnnotationLiteral): string => {
  if (literal.language) return `@${literal.language}`;
  const datatype = literalDatatype(literal);
  if (!datatype) return '';
  return datatype.startsWith(XSD) ? `xsd:${datatype.slice(XSD.length)}` : datatype;
};

export const literalMutationFields = (
  literal?: Pick<AnnotationLiteral, 'language' | 'datatype'>,
): { language?: string; datatype?: string } =>
  literal ? { language: literal.language || '', datatype: literalDatatype(literal) } : {};

export const sameLanguage = (a?: string | null, b?: string | null): boolean =>
  (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

type LiteralRef = { property: string; value: string; language?: string; datatype?: string | null };

export const withoutLiteral = (
  literals: AnnotationLiteral[] | undefined,
  target: LiteralRef,
): AnnotationLiteral[] | undefined => {
  if (!literals) return literals;
  const ref = { language: target.language || '', datatype: target.datatype };
  const index = literals.findIndex(
    (l) =>
      l.property === target.property &&
      l.value === target.value &&
      sameLanguage(l.language, ref.language) &&
      (literalDatatype(l) || '') === (literalDatatype(ref) || ''),
  );
  return index < 0 ? literals : [...literals.slice(0, index), ...literals.slice(index + 1)];
};

export const replaceLiteral = (
  literals: AnnotationLiteral[] | undefined,
  previous: LiteralRef,
  next: LiteralRef,
): AnnotationLiteral[] | undefined => {
  const remaining = withoutLiteral(literals, previous);
  if (!remaining) return remaining;
  const language = (next.language || '').trim().toLowerCase();
  return [...remaining, { property: next.property, value: next.value, language, datatype: language ? null : next.datatype || null }];
};
