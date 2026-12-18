import { describe, expect, it } from 'vitest';
import { DEFAULT_JSONLD_CONTEXT, insertCitationNodeIntoJsonLd } from '../utils/jsonLdCitation';

const node = { '@id': 'urn:citation:AB12', '@type': ['owl:NamedIndividual', 'bibo:Document'], 'dcterms:title': 'T' };

function contextOf(result: string): any {
  return JSON.parse(result)['@context'];
}

describe('insertCitationNodeIntoJsonLd prefixes', () => {
  it('adds the missing citation prefixes to an existing object context and keeps the user ones', () => {
    const doc = JSON.stringify({ '@context': { ex: 'http://example.org/', owl: 'http://www.w3.org/2002/07/owl#' }, '@graph': [] });

    const context = contextOf(insertCitationNodeIntoJsonLd(doc, node));

    expect(context.ex).toBe('http://example.org/');
    expect(context.dcterms).toBe(DEFAULT_JSONLD_CONTEXT.dcterms);
    expect(context.bibo).toBe(DEFAULT_JSONLD_CONTEXT.bibo);
  });

  it('does not overwrite a prefix the user already defined differently', () => {
    const doc = JSON.stringify({ '@context': { bibo: 'http://my.org/bibo#' }, '@graph': [] });

    expect(contextOf(insertCitationNodeIntoJsonLd(doc, node)).bibo).toBe('http://my.org/bibo#');
  });

  it('turns a URL context into a list that keeps the URL and adds the prefixes', () => {
    const doc = JSON.stringify({ '@context': 'http://example.org/ctx.jsonld', '@graph': [] });

    const context = contextOf(insertCitationNodeIntoJsonLd(doc, node));

    expect(context[0]).toBe('http://example.org/ctx.jsonld');
    expect(context[1].dcterms).toBe(DEFAULT_JSONLD_CONTEXT.dcterms);
  });

  it('adds the prefixes into the object inside a context list, or appends one', () => {
    const withObject = JSON.stringify({ '@context': ['http://example.org/ctx.jsonld', { ex: 'http://example.org/' }], '@graph': [] });
    const withoutObject = JSON.stringify({ '@context': ['http://example.org/ctx.jsonld'], '@graph': [] });

    const first = contextOf(insertCitationNodeIntoJsonLd(withObject, node));
    const second = contextOf(insertCitationNodeIntoJsonLd(withoutObject, node));

    expect(first).toHaveLength(2);
    expect(first[1].ex).toBe('http://example.org/');
    expect(first[1].bibo).toBe(DEFAULT_JSONLD_CONTEXT.bibo);
    expect(second[1].bibo).toBe(DEFAULT_JSONLD_CONTEXT.bibo);
  });

  it('wraps a bare array of nodes with a context so the new citation resolves', () => {
    const parsed = JSON.parse(insertCitationNodeIntoJsonLd(JSON.stringify([{ '@id': 'http://example.org/a' }]), node));

    expect(parsed['@context'].dcterms).toBe(DEFAULT_JSONLD_CONTEXT.dcterms);
    expect(parsed['@graph']).toHaveLength(2);
  });

  it('puts the citation in the graph after the node at the given index', () => {
    const doc = JSON.stringify({ '@context': {}, '@graph': [{ '@id': 'a' }, { '@id': 'b' }] });

    const graph = JSON.parse(insertCitationNodeIntoJsonLd(doc, node, 0))['@graph'];

    expect(graph.map((n: any) => n['@id'])).toEqual(['a', 'urn:citation:AB12', 'b']);
  });
});
