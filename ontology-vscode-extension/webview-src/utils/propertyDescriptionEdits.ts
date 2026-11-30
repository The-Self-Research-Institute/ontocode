import type { MutationOp } from '../services/ontologyMutationService';
import { BUILT_IN_PREFIXES } from './builtInPrefixes';

export function namedDatatypeIri(value: string): string | undefined {
  const text = value.trim();
  if (!/^[a-z][a-z0-9+.-]*:[^\s<>"{}|\\^\x60]+$/i.test(text)) return undefined;
  // A Manchester facet expression also starts with a datatype IRI.
  if (text.includes('[') && !/^https?:\/\/\[[\da-f:.]+\](?:[/:?#]|$)/i.test(text)) return undefined;
  return text.replace(/^([a-z]+):/, (prefix, key: string) => BUILT_IN_PREFIXES[key] ?? prefix);
}

export function invertedPropertyEdit(
  iri: string, section: 'inverse' | 'equivalent', target: string, previous: string | null,
): MutationOp[] {
  // InverseOf(p, inverse(q)) is equivalent to EquivalentProperties(p, q).
  const ops: MutationOp[] = [];
  if (previous) {
    ops.push({ type: section === 'inverse' ? 'deleteInverseProperty' : 'deleteEquivalentProperty', iri, target: previous });
  }
  ops.push({ type: section === 'inverse' ? 'addEquivalentProperty' : 'addInverseProperty', iri, target });
  return ops;
}
