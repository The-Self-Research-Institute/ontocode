import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
vi.mock('../services/apiClient', () => ({ default: { post: (...args: unknown[]) => post(...args) } }));

import { ontologyMutationService } from '../services/ontologyMutationService';
import { literalKind, literalTag, XSD_STRING } from '../utils/assertionLiteral';

const INT = 'http://www.w3.org/2001/XMLSchema#integer';

const sentOp = () => (post.mock.calls[0][1] as { ops: Record<string, unknown>[] }).ops[0];

describe('literal kind and tag', () => {
  it('uses the language when there is one', () => {
    expect(literalKind({ lang: 'en', datatype: INT })).toEqual({ language: 'en' });
  });

  it('treats a plain literal as an exact string', () => {
    expect(literalKind({})).toEqual({ datatype: XSD_STRING });
  });

  it('keeps a typed literal typed', () => {
    expect(literalKind({ datatype: INT })).toEqual({ datatype: INT });
  });

  it('shows nothing for plain strings, the language for tagged text and the type name otherwise', () => {
    expect(literalTag({})).toBe('');
    expect(literalTag({ datatype: XSD_STRING })).toBe('');
    expect(literalTag({ lang: 'en' })).toBe('@en');
    expect(literalTag({ datatype: INT })).toBe('^^integer');
  });
});

describe('data assertion mutations', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ success: true, changed: true });
  });

  it('deletes exactly the typed value when the row is known', async () => {
    await ontologyMutationService.deleteDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U', { datatype: INT });
    expect(sentOp()).toMatchObject({ type: 'deleteDataPropertyAssertion', value: '5', datatype: INT });
    expect(sentOp()).not.toHaveProperty('language');
  });

  it('deletes exactly the plain value when the row has no type and no language', async () => {
    await ontologyMutationService.deleteDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U', {});
    expect(sentOp()).toMatchObject({ datatype: XSD_STRING });
  });

  it('deletes exactly the language value', async () => {
    await ontologyMutationService.deleteDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U', { lang: 'en' });
    expect(sentOp()).toMatchObject({ language: 'en' });
    expect(sentOp()).not.toHaveProperty('datatype');
  });

  it('keeps the old behaviour when the caller does not know the kind', async () => {
    await ontologyMutationService.deleteDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U');
    expect(sentOp()).not.toHaveProperty('datatype');
    expect(sentOp()).not.toHaveProperty('language');
  });

  it('sends the type when adding a negative data assertion', async () => {
    await ontologyMutationService.addNegativeDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U', undefined, INT);
    expect(sentOp()).toMatchObject({ type: 'addNegativeDataPropertyAssertion', datatype: INT });
  });

  it('deletes a negative data assertion by its exact kind', async () => {
    await ontologyMutationService.deleteNegativeDataPropertyAssertion('p', 'ind', 'prop', '5', 'u', 'U', { lang: 'fr' });
    expect(sentOp()).toMatchObject({ type: 'deleteNegativeDataPropertyAssertion', language: 'fr' });
  });
});
