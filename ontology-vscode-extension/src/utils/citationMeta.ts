import { citationBlock, citationJsonLd, type CitationFormat as BlockFormat, type CitationMeta } from './citationBlocks';

interface Creator {
  firstName?: string;
  lastName?: string;
  name?: string;
}

function extraDoi(extra: string): string {
  return extra.match(/^DOI:\s*(\S+)/im)?.[1] ?? '';
}

export function citationMetaFrom(key: string, item: any, doi?: string): CitationMeta {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const tags: string[] = Array.isArray(item.tags)
    ? item.tags.map((t: any) => (typeof t === 'string' ? t : text(t?.tag))).filter(Boolean)
    : [];
  return {
    key,
    title: text(item.title),
    authors: ((item.creators ?? []) as Creator[])
      .map((c) => `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || (c.name ?? '').trim())
      .filter(Boolean),
    year: text(item.date).match(/\d{4}/)?.[0] ?? '',
    doi: doi ?? (text(item.doi) || extraDoi(text(item.extra))),
    url: text(item.url),
    abstractNote: text(item.abstractNote),
    publicationTitle: text(item.publicationTitle),
    volume: text(item.volume),
    issue: text(item.issue),
    pages: text(item.pages),
    publisher: text(item.publisher),
    itemType: text(item.itemType),
    tags,
    isbn: text(item.ISBN ?? item.isbn),
    issn: text(item.ISSN ?? item.issn),
    language: text(item.language),
    rights: text(item.rights),
  };
}

const TURTLE_PREFIXES = [
  '@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .',
  '@prefix owl: <http://www.w3.org/2002/07/owl#> .',
  '@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .',
  '@prefix dcterms: <http://purl.org/dc/terms/> .',
  '@prefix bibo: <http://purl.org/ontology/bibo/> .',
  '@prefix foaf: <http://xmlns.com/foaf/0.1/> .',
];

export function renderCitation(format: 'turtle' | 'rdfxml' | 'jsonld', meta: CitationMeta): string {
  if (format === 'jsonld') {
    return JSON.stringify(citationJsonLd(meta), null, 2);
  }
  const block = citationBlock(format as BlockFormat, meta).join('\n').trim();
  return format === 'turtle' ? `${TURTLE_PREFIXES.join('\n')}\n\n${block}\n` : block;
}
